
import test from "node:test";
import assert from "node:assert/strict";

import { PostgresTaskStore } from "../core/postgres-task-store.js";
import { ProductionTaskManager } from "../core/production-task-manager.js";
import {
  createPostgresProductionTaskManager
} from "../core/postgres-task-manager-factory.js";

class FakePgPool {
  constructor() {
    this.calls = [];
    this.releaseCount = 0;
  }

  async connect() {
    return {
      query: async (sql, params = []) => {
        const normalized = sql.replace(/\s+/g, " ").trim();

        this.calls.push({
          sql: normalized,
          params
        });

        if (
          normalized.startsWith(
            "SELECT id, data FROM production_tasks"
          )
        ) {
          return { rows: [] };
        }

        return { rows: [] };
      },

      release: () => {
        this.releaseCount += 1;
      }
    };
  }
}

test("factory creates manager with PostgreSQL store", () => {
  const pool = new FakePgPool();

  const manager = createPostgresProductionTaskManager({
    pool,
    managerOptions: {
      handler: async () => ({ success: true }),
      workerId: "factory-test-worker"
    }
  });

  assert.ok(manager instanceof ProductionTaskManager);
  assert.ok(manager.store instanceof PostgresTaskStore);
  assert.equal(manager.workerId, "factory-test-worker");
});

test("factory requires a PostgreSQL-compatible pool", () => {
  assert.throws(
    () => createPostgresProductionTaskManager(),
    /PostgreSQL-compatible pool/
  );

  assert.throws(
    () => createPostgresProductionTaskManager({
      pool: {}
    }),
    /PostgreSQL-compatible pool/
  );
});

test("manager initialization uses PostgreSQL transactions", async () => {
  const pool = new FakePgPool();

  const manager = createPostgresProductionTaskManager({
    pool,
    managerOptions: {
      handler: async () => ({ success: true })
    }
  });

  await manager.initialize();

  const sql = pool.calls.map(call => call.sql);

  assert.ok(sql.includes("BEGIN"));
  assert.ok(
    sql.some(query => query.includes("pg_advisory_xact_lock"))
  );
  assert.ok(
    sql.some(query =>
      query.startsWith("SELECT id, data FROM production_tasks")
    )
  );
  assert.ok(sql.includes("COMMIT"));

  assert.equal(pool.releaseCount, 1);
});

test("manager enqueue writes task and event through PostgreSQL adapter", async () => {
  const pool = new FakePgPool();

  const manager = createPostgresProductionTaskManager({
    pool,
    managerOptions: {
      handler: async () => ({ success: true }),
      workerId: "factory-enqueue-test"
    }
  });

  const task = await manager.enqueue({
    projectId: "project-factory-test",
    type: "prepare_scene",
    idempotencyKey: "prepare-scene-001",
    payload: {
      sceneId: "scene-001"
    }
  });

  assert.equal(task.projectId, "project-factory-test");
  assert.equal(task.type, "prepare_scene");
  assert.equal(task.idempotencyKey, "prepare-scene-001");

  const sql = pool.calls.map(call => call.sql);

  assert.ok(
    sql.some(query => query.startsWith("INSERT INTO production_tasks"))
  );

  assert.ok(
    sql.some(query => query.startsWith("INSERT INTO production_events"))
  );

  assert.ok(pool.calls.filter(call => call.sql === "COMMIT").length >= 2);
  assert.equal(pool.releaseCount, 2);
});
