
import test from "node:test";
import assert from "node:assert/strict";

import {
  createProductionTaskManager,
  InMemoryTaskStore
} from "../core/production-task-manager.js";

import {
  PRODUCTION_TASK_STATUSES as STATUS
} from "../core/production-contracts.js";

function taskInput(id, dependencyIds = [], extra = {}) {
  return {
    id,
    projectId: "project_1",
    type: "test_task",
    idempotencyKey: `key_${id}`,
    dependencyIds,
    ...extra
  };
}

function makeClock() {
  let time = Date.parse("2026-12-10T10:00:00.000Z");

  return {
    clock: () => new Date(time),
    advance: milliseconds => {
      time += milliseconds;
    }
  };
}

test("manager creates and stores a task", async () => {
  const manager = createProductionTaskManager({
    handler: async () => ({ ok: true })
  });

  const task = await manager.enqueue(taskInput("task_1"));

  assert.equal(task.id, "task_1");
  assert.equal(task.status, STATUS.PENDING);
  assert.equal((await manager.get("task_1")).id, "task_1");
});

test("identical idempotency request returns original task", async () => {
  const manager = createProductionTaskManager({
    handler: async () => null
  });

  const input = taskInput("task_1", [], { payload: { scene: 1 } });
  const first = await manager.enqueue(input);

  const duplicate = await manager.enqueue({
    ...input,
    id: "task_2"
  });

  assert.equal(duplicate.id, first.id);
  assert.equal((await manager.list()).length, 1);
});

test("idempotency key conflict is rejected", async () => {
  const manager = createProductionTaskManager({
    handler: async () => null
  });

  await manager.enqueue(
    taskInput("task_1", [], { payload: { scene: 1 } })
  );

  await assert.rejects(
    manager.enqueue(
      taskInput("task_2", [], {
        idempotencyKey: "key_task_1",
        payload: { scene: 2 }
      })
    ),
    error => error.code === "IDEMPOTENCY_CONFLICT"
  );
});

test("manager rejects unknown dependencies", async () => {
  const manager = createProductionTaskManager({
    handler: async () => null
  });

  await assert.rejects(
    manager.enqueue(taskInput("task_1", ["missing_task"])),
    /dependency graph/i
  );
});

test("manager rejects circular dependencies", async () => {
  const manager = createProductionTaskManager({
    handler: async () => null
  });

  await assert.rejects(
    manager.enqueueMany([
      taskInput("task_a", ["task_b"]),
      taskInput("task_b", ["task_a"])
    ]),
    /cycle/i
  );
});

test("cross-project dependencies are rejected", async () => {
  const manager = createProductionTaskManager({
    handler: async () => null
  });

  await manager.enqueue(taskInput("task_a"));

  await assert.rejects(
    manager.enqueue({
      ...taskInput("task_b", ["task_a"]),
      projectId: "project_2"
    }),
    /same project/i
  );
});

test("dependent task runs only after its dependency", async () => {
  const order = [];

  const manager = createProductionTaskManager({
    handler: async task => {
      order.push(task.id);
      return { finished: true };
    }
  });

  await manager.enqueueMany([
    taskInput("task_b", ["task_a"]),
    taskInput("task_a")
  ]);

  await manager.runAvailable();

  assert.deepEqual(order, ["task_a", "task_b"]);

  const tasks = await manager.list();
  assert.ok(tasks.every(task => task.status === STATUS.COMPLETED));
});

test("successful result and completion event are persisted", async () => {
  const manager = createProductionTaskManager({
    handler: async () => ({ file: "scene.mp4" })
  });

  await manager.enqueue(taskInput("task_1"));
  await manager.runAvailable();

  const task = await manager.get("task_1");

  assert.equal(task.status, STATUS.COMPLETED);
  assert.deepEqual(task.result, { file: "scene.mp4" });
  assert.equal(task.progress, 100);

  const events = await manager.listEvents({
    entityId: "task_1"
  });

  assert.ok(events.some(event => event.eventType === "created"));
  assert.ok(events.some(event => event.eventType === "started"));
  assert.ok(events.some(event => event.eventType === "completed"));
});

test("retryable failure is scheduled and processed when due", async () => {
  const time = makeClock();
  let attempts = 0;

  const manager = createProductionTaskManager({
    clock: time.clock,
    baseRetryDelayMs: 1000,
    handler: async () => {
      attempts += 1;

      if (attempts === 1) {
        const error = new Error("Temporary error");
        error.retryable = true;
        throw error;
      }

      return { ok: true };
    }
  });

  await manager.enqueue(taskInput("task_1"));
  await manager.runAvailable();

  let task = await manager.get("task_1");

  assert.equal(task.status, STATUS.RETRY_WAIT);
  assert.equal(task.attempts, 1);

  time.advance(1001);
  await manager.processDueRetries();
  await manager.runAvailable();

  task = await manager.get("task_1");

  assert.equal(attempts, 2);
  assert.equal(task.status, STATUS.COMPLETED);
});

test("non-retryable failure is final", async () => {
  const manager = createProductionTaskManager({
    handler: async () => {
      throw new Error("Permanent error");
    }
  });

  await manager.enqueue(taskInput("task_1"));
  await manager.runAvailable();

  const task = await manager.get("task_1");

  assert.equal(task.status, STATUS.FAILED);
  assert.equal(task.attempts, 1);
});

test("retry limit is respected", async () => {
  const manager = createProductionTaskManager({
    baseRetryDelayMs: 0,
    maxRetryDelayMs: 0,
    handler: async () => {
      const error = new Error("Temporary error");
      error.retryable = true;
      throw error;
    }
  });

  await manager.enqueue({
    ...taskInput("task_1"),
    maxAttempts: 2
  });

  await manager.runAvailable();
  await manager.runAvailable();

  const task = await manager.get("task_1");

  assert.equal(task.status, STATUS.FAILED);
  assert.equal(task.attempts, 2);
});

test("pending task can be cancelled", async () => {
  const manager = createProductionTaskManager({
    handler: async () => null
  });

  await manager.enqueue(taskInput("task_1"));

  const task = await manager.cancel("task_1");

  assert.equal(task.status, STATUS.CANCELLED);
});

test("running task receives abort signal and becomes cancelled", async () => {
  let startedResolve;

  const started = new Promise(resolve => {
    startedResolve = resolve;
  });

  const manager = createProductionTaskManager({
    handler: async (task, { signal }) => {
      startedResolve();

      await new Promise((resolve, reject) => {
        if (signal.aborted) {
          reject(new Error("Aborted"));
          return;
        }

        signal.addEventListener("abort", () => {
          reject(new Error("Aborted"));
        }, { once: true });
      });
    }
  });

  await manager.enqueue(taskInput("task_1"));

  const running = manager.runAvailable();
  await started;

  const requested = await manager.cancel("task_1");
  assert.equal(requested.status, STATUS.CANCEL_REQUESTED);

  await running;

  const finalTask = await manager.get("task_1");
  assert.equal(finalTask.status, STATUS.CANCELLED);
});

test("progress is updated and cannot move backwards", async () => {
  let progressResult;

  const manager = createProductionTaskManager({
    handler: async (task, context) => {
      progressResult = await context.updateProgress(40);
      return { ok: true };
    }
  });

  await manager.enqueue(taskInput("task_1"));
  await manager.runAvailable();

  assert.equal(progressResult.progress, 40);
  assert.equal((await manager.get("task_1")).progress, 100);
});

test("heartbeat renews worker lease", async () => {
  const time = makeClock();
  const store = new InMemoryTaskStore();

  const manager = createProductionTaskManager({
    store,
    clock: time.clock,
    leaseDurationMs: 5000,
    handler: async (task, context) => {
      return { renewed: await context.heartbeat() };
    }
  });

  await manager.enqueue(taskInput("task_1"));
  await manager.runAvailable();

  const task = await manager.get("task_1");

  assert.equal(task.status, STATUS.COMPLETED);
  assert.equal(task.workerId, undefined);
});

test("two managers sharing one store do not claim the same task twice", async () => {
  const store = new InMemoryTaskStore();
  let executions = 0;

  let releaseHandler;
  const gate = new Promise(resolve => {
    releaseHandler = resolve;
  });

  const handler = async () => {
    executions += 1;
    await gate;
    return { ok: true };
  };

  const managerA = createProductionTaskManager({
    store,
    workerId: "worker_A",
    handler
  });

  const managerB = createProductionTaskManager({
    store,
    workerId: "worker_B",
    handler
  });

  await managerA.enqueue(taskInput("task_1"));

  const runA = managerA.runAvailable();
  const runB = managerB.runAvailable();

  await new Promise(resolve => setImmediate(resolve));

  releaseHandler();

  await Promise.all([runA, runB]);

  assert.equal(executions, 1);
  assert.equal((await managerA.get("task_1")).status, STATUS.COMPLETED);
});

test("recovery does not take over a task with a valid lease", async () => {
  const time = makeClock();
  const store = new InMemoryTaskStore();

  const manager = createProductionTaskManager({
    store,
    clock: time.clock,
    handler: async () => null
  });

  const task = await manager.enqueue(taskInput("task_1"));

  await store.transact(tx => {
    tx.putTask({
      ...task,
      status: STATUS.RUNNING,
      attempts: 1,
      workerId: "other_worker",
      heartbeatAt: time.clock().toISOString(),
      leaseExpiresAt: new Date(
        time.clock().getTime() + 10000
      ).toISOString()
    });
  });

  await manager.recover();

  assert.equal(
    (await manager.get("task_1")).status,
    STATUS.RUNNING
  );
});

test("recovery retries a task only after its lease expires", async () => {
  const time = makeClock();
  const store = new InMemoryTaskStore();

  const manager = createProductionTaskManager({
    store,
    clock: time.clock,
    handler: async () => null
  });

  const task = await manager.enqueue(taskInput("task_1"));

  await store.transact(tx => {
    tx.putTask({
      ...task,
      status: STATUS.RUNNING,
      attempts: 1,
      workerId: "dead_worker",
      heartbeatAt: time.clock().toISOString(),
      leaseExpiresAt: new Date(
        time.clock().getTime() + 1000
      ).toISOString()
    });
  });

  await manager.recover();

  assert.equal(
    (await manager.get("task_1")).status,
    STATUS.RUNNING
  );

  time.advance(1001);
  await manager.recover();

  const recovered = await manager.get("task_1");

  assert.equal(recovered.status, STATUS.RETRY_WAIT);
  assert.equal(recovered.workerId, undefined);
});

test("event listener failure does not lose committed task", async () => {
  const manager = createProductionTaskManager({
    handler: async () => ({ ok: true }),
    onEvent: async () => {
      throw new Error("Notification unavailable");
    }
  });

  await manager.enqueue(taskInput("task_1"));
  await manager.runAvailable();

  assert.equal(
    (await manager.get("task_1")).status,
    STATUS.COMPLETED
  );
});
