
import test from "node:test";
import assert from "node:assert/strict";

import { PostgresTaskStore } from "../core/postgres-task-store.js";

function clone(value) {
  return structuredClone(value);
}

function cloneState(state) {
  return {
    tasks: new Map(
      [...state.tasks.entries()].map(([key, value]) => [key, clone(value)])
    ),
    events: new Map(
      [...state.events.entries()].map(([key, value]) => [key, clone(value)])
    )
  };
}

class FakePgPool {
  constructor() {
    this.state = {
      tasks: new Map(),
      events: new Map()
    };

    this.calls = [];
    this.releaseCount = 0;
    this.failOnEventInsert = false;
  }

  async connect() {
    let workingState = null;

    return {
      query: async (sql, params = []) => {
        const normalized = sql.replace(/\s+/g, " ").trim();
        this.calls.push({ sql: normalized, params: clone(params) });

        if (normalized === "BEGIN") {
          workingState = cloneState(this.state);
          return { rows: [] };
        }

        if (normalized === "COMMIT") {
          this.state = workingState;
          workingState = null;
          return { rows: [] };
        }

        if (normalized === "ROLLBACK") {
          workingState = null;
          return { rows: [] };
        }

        if (normalized.includes("pg_advisory_xact_lock")) {
          return { rows: [] };
        }

        if (normalized.startsWith("SELECT id, data FROM production_tasks")) {
          return {
            rows: [...workingState.tasks.values()].map(task => ({
              id: task.id,
              data: clone(task.data)
            }))
          };
        }

        if (normalized.startsWith("INSERT INTO production_tasks")) {
          const [
            id,
            schemaVersion,
            projectId,
            taskType,
            status,
            idempotencyKey,
            attempts,
            maxAttempts,
            progress,
            dependencyIds,
            workerId,
            heartbeatAt,
            leaseExpiresAt,
            nextAttemptAt,
            startedAt,
            completedAt,
            dataJson,
            createdAt,
            updatedAt
          ] = params;

          const data = JSON.parse(dataJson);

          for (const existing of workingState.tasks.values()) {
            if (
              existing.id !== id &&
              existing.projectId === projectId &&
              existing.idempotencyKey === idempotencyKey
            ) {
              const error = new Error("duplicate idempotency key");
              error.code = "23505";
              throw error;
            }
          }

          workingState.tasks.set(id, {
            id,
            schemaVersion,
            projectId,
            taskType,
            status,
            idempotencyKey,
            attempts,
            maxAttempts,
            progress,
            dependencyIds,
            workerId,
            heartbeatAt,
            leaseExpiresAt,
            nextAttemptAt,
            startedAt,
            completedAt,
            data,
            createdAt,
            updatedAt
          });

          return { rows: [] };
        }

        if (normalized.startsWith("SELECT data FROM production_events")) {
          let rows = [...workingState.events.values()];

          if (normalized.includes("project_id = $1")) {
            rows = rows.filter(event => event.projectId === params[0]);
          }

          if (normalized.includes("entity_id = $")) {
            const entityParamIndex = normalized.includes("project_id = $1")
              ? 1
              : 0;

            rows = rows.filter(
              event => event.entityId === params[entityParamIndex]
            );
          }

          rows.sort((a, b) =>
            a.occurredAt.localeCompare(b.occurredAt)
          );

          return {
            rows: rows.map(event => ({ data: clone(event.data) }))
          };
        }

        if (normalized.startsWith("INSERT INTO production_events")) {
          if (this.failOnEventInsert) {
            throw new Error("Simulated event insert failure");
          }

          const [
            id,
            schemaVersion,
            projectId,
            eventType,
            entityId,
            occurredAt,
            payloadJson,
            dataJson,
            createdAt
          ] = params;

          if (workingState.events.has(id)) {
            const error = new Error("duplicate event ID");
            error.code = "23505";
            throw error;
          }

          workingState.events.set(id, {
            id,
            schemaVersion,
            projectId,
            eventType,
            entityId,
            occurredAt,
            payload: JSON.parse(payloadJson),
            data: JSON.parse(dataJson),
            createdAt
          });

          return { rows: [] };
        }

        throw new Error(`Unexpected SQL in test: ${normalized}`);
      },

      release: () => {
        this.releaseCount += 1;
      }
    };
  }
}

function createStore(pool = new FakePgPool(), options = {}) {
  return {
    pool,
    store: new PostgresTaskStore({
      pool,
      ...options
    })
  };
}

function makeTask(overrides = {}) {
  return {
    id: "task-1",
    schemaVersion: 1,
    projectId: "project-1",
    type: "render_scene",
    status: "pending",
    idempotencyKey: "render-scene-1",
    attempts: 0,
    maxAttempts: 3,
    progress: 0,
    dependencyIds: [],
    workerId: null,
    heartbeatAt: null,
    leaseExpiresAt: null,
    nextAttemptAt: null,
    startedAt: null,
    completedAt: null,
    createdAt: "2026-12-10T10:00:00.000Z",
    updatedAt: "2026-12-10T10:00:00.000Z",
    payload: {
      sceneId: "scene-1"
    },
    ...overrides
  };
}

function makeEvent(overrides = {}) {
  return {
    id: "event-1",
    schemaVersion: 1,
    projectId: "project-1",
    eventType: "created",
    entityId: "task-1",
    occurredAt: "2026-12-10T10:00:00.000Z",
    payload: {
      status: "pending"
    },
    createdAt: "2026-12-10T10:00:00.000Z",
    ...overrides
  };
}

test("constructor requires a PostgreSQL-compatible pool", () => {
  assert.throws(
    () => new PostgresTaskStore(),
    /PostgreSQL-compatible pool/
  );

  assert.throws(
    () => new PostgresTaskStore({ pool: {} }),
    /PostgreSQL-compatible pool/
  );
});

test("constructor validates advisory lock keys", () => {
  const pool = new FakePgPool();

  assert.throws(
    () => new PostgresTaskStore({
      pool,
      advisoryLockKey1: 1.5
    }),
    /must be an integer/
  );
});

test("transact requires a callback", async () => {
  const { store } = createStore();

  await assert.rejects(
    store.transact(),
    /requires a callback/
  );
});

test("transaction saves a task and an event", async () => {
  const { pool, store } = createStore();
  const task = makeTask();
  const event = makeEvent();

  await store.transact(async tx => {
    tx.putTask(task);
    tx.appendEvent(event);
  });

  assert.equal(pool.state.tasks.size, 1);
  assert.equal(pool.state.events.size, 1);

  assert.deepEqual(
    pool.state.tasks.get("task-1").data,
    task
  );

  assert.deepEqual(
    pool.state.events.get("event-1").data,
    event
  );

  assert.ok(
    pool.calls.some(call => call.sql === "BEGIN")
  );

  assert.ok(
    pool.calls.some(call => call.sql === "COMMIT")
  );

  assert.equal(pool.releaseCount, 1);
});

test("saved tasks can be read in a later transaction", async () => {
  const { store } = createStore();
  const task = makeTask();

  await store.transact(tx => {
    tx.putTask(task);
  });

  const loaded = await store.transact(tx => tx.getTask("task-1"));

  assert.deepEqual(loaded, task);
});

test("listTasks returns copies of stored tasks", async () => {
  const { store } = createStore();
  const task = makeTask();

  await store.transact(tx => {
    tx.putTask(task);
  });

  const loaded = await store.transact(tx => tx.listTasks());

  assert.equal(loaded.length, 1);
  assert.deepEqual(loaded[0], task);

  loaded[0].status = "changed";

  const reloaded = await store.transact(tx => tx.getTask("task-1"));

  assert.equal(reloaded.status, "pending");
});

test("listEvents returns stored events and supports filters", async () => {
  const { store } = createStore();

  await store.transact(tx => {
    tx.appendEvent(makeEvent());

    tx.appendEvent(makeEvent({
      id: "event-2",
      projectId: "project-2",
      entityId: "task-2"
    }));

    tx.appendEvent(makeEvent({
      id: "event-3",
      entityId: "task-3"
    }));
  });

  const all = await store.transact(tx => tx.listEvents());
  const byProject = await store.transact(
    tx => tx.listEvents({ projectId: "project-1" })
  );
  const byEntity = await store.transact(
    tx => tx.listEvents({ entityId: "task-2" })
  );

  assert.equal(all.length, 3);
  assert.equal(byProject.length, 2);
  assert.equal(byEntity.length, 1);
  assert.equal(byEntity[0].id, "event-2");
});

test("listEvents includes events appended in the same transaction", async () => {
  const { store } = createStore();

  const events = await store.transact(async tx => {
    tx.appendEvent(makeEvent());

    return tx.listEvents({
      projectId: "project-1"
    });
  });

  assert.equal(events.length, 1);
  assert.equal(events[0].id, "event-1");
});

test("transaction rolls back when the callback throws", async () => {
  const { pool, store } = createStore();

  await assert.rejects(
    store.transact(tx => {
      tx.putTask(makeTask());
      throw new Error("Callback failed");
    }),
    /Callback failed/
  );

  assert.equal(pool.state.tasks.size, 0);
  assert.equal(pool.state.events.size, 0);

  assert.ok(
    pool.calls.some(call => call.sql === "ROLLBACK")
  );

  assert.equal(pool.releaseCount, 1);
});

test("transaction rolls back task writes when event insertion fails", async () => {
  const pool = new FakePgPool();
  pool.failOnEventInsert = true;

  const { store } = createStore(pool);

  await assert.rejects(
    store.transact(tx => {
      tx.putTask(makeTask());
      tx.appendEvent(makeEvent());
    }),
    /Simulated event insert failure/
  );

  assert.equal(pool.state.tasks.size, 0);
  assert.equal(pool.state.events.size, 0);

  assert.ok(
    pool.calls.some(call => call.sql === "ROLLBACK")
  );

  assert.equal(pool.releaseCount, 1);
});

test("advisory transaction lock uses configured keys", async () => {
  const { pool, store } = createStore(
    new FakePgPool(),
    {
      advisoryLockKey1: 12345,
      advisoryLockKey2: 67890
    }
  );

  await store.transact(() => "ok");

  const lockCall = pool.calls.find(call =>
    call.sql.includes("pg_advisory_xact_lock")
  );

  assert.ok(lockCall);
  assert.deepEqual(lockCall.params, [12345, 67890]);
});

test("duplicate event IDs in one transaction are rejected", async () => {
  const { pool, store } = createStore();

  await assert.rejects(
    store.transact(tx => {
      tx.appendEvent(makeEvent());
      tx.appendEvent(makeEvent());
    }),
    /Duplicate event ID/
  );

  assert.equal(pool.state.events.size, 0);
});

test("database errors release the client", async () => {
  const pool = new FakePgPool();
  pool.failOnEventInsert = true;

  const { store } = createStore(pool);

  await assert.rejects(
    store.transact(tx => {
      tx.appendEvent(makeEvent());
    }),
    /Simulated event insert failure/
  );

  assert.equal(pool.releaseCount, 1);
});
