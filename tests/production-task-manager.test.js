
import test from "node:test";
import assert from "node:assert/strict";

import {
  createProductionTaskManager,
  InMemoryTaskStore
} from "../core/production-task-manager.js";

import {
  PRODUCTION_TASK_STATUSES as STATUS
} from "../core/production-contracts.js";

function taskInput(id, dependencyIds = []) {
  return {
    id,
    projectId: "project_1",
    type: "test_task",
    idempotencyKey: `key_${id}`,
    dependencyIds
  };
}

test("manager creates and stores a task", async () => {
  const manager = createProductionTaskManager({
    handler: async () => ({ ok: true })
  });

  const task = await manager.enqueue(taskInput("task_1"));

  assert.equal(task.id, "task_1");
  assert.equal(task.status, STATUS.PENDING);

  const stored = await manager.get("task_1");

  assert.equal(stored.id, "task_1");
});

test("idempotency prevents duplicate tasks", async () => {
  const manager = createProductionTaskManager({
    handler: async () => null
  });

  const first = await manager.enqueue(taskInput("task_1"));

  const duplicate = await manager.enqueue({
    ...taskInput("task_2"),
    idempotencyKey: first.idempotencyKey
  });

  assert.equal(duplicate.id, first.id);
  assert.equal((await manager.list()).length, 1);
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

test("dependent task runs only after its dependency", async () => {
  const executionOrder = [];

  const manager = createProductionTaskManager({
    handler: async task => {
      executionOrder.push(task.id);
      return { finished: true };
    }
  });

  await manager.enqueueMany([
    taskInput("task_b", ["task_a"]),
    taskInput("task_a")
  ]);

  await manager.runAvailable();

  assert.deepEqual(executionOrder, ["task_a", "task_b"]);

  const tasks = await manager.list();

  assert.ok(tasks.every(task => task.status === STATUS.COMPLETED));
});

test("successful task result is persisted", async () => {
  const manager = createProductionTaskManager({
    handler: async () => ({ file: "scene.mp4" })
  });

  await manager.enqueue(taskInput("task_1"));
  await manager.runAvailable();

  const task = await manager.get("task_1");

  assert.equal(task.status, STATUS.COMPLETED);
  assert.deepEqual(task.result, { file: "scene.mp4" });
  assert.equal(task.progress, 100);
});

test("retryable failure is scheduled for retry", async () => {
  let attempts = 0;

  const manager = createProductionTaskManager({
    handler: async () => {
      attempts += 1;

      const error = new Error("Temporary error");
      error.retryable = true;
      throw error;
    },
    baseRetryDelayMs: 60000
  });

  await manager.enqueue(taskInput("task_1"));
  await manager.runAvailable();

  const task = await manager.get("task_1");

  assert.equal(attempts, 1);
  assert.equal(task.status, STATUS.RETRY_WAIT);
  assert.equal(task.attempts, 1);
  assert.ok(task.nextAttemptAt);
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

test("cancel prevents a pending task from running", async () => {
  let called = false;

  const manager = createProductionTaskManager({
    handler: async () => {
      called = true;
    }
  });

  await manager.enqueue(taskInput("task_1"));
  await manager.cancel("task_1");
  await manager.runAvailable();

  const task = await manager.get("task_1");

  assert.equal(task.status, STATUS.CANCELLED);
  assert.equal(called, false);
});

test("failed dependency causes dependent task to be skipped", async () => {
  const manager = createProductionTaskManager({
    handler: async task => {
      if (task.id === "task_a") {
        throw new Error("Failed");
      }
    }
  });

  await manager.enqueueMany([
    taskInput("task_a"),
    taskInput("task_b", ["task_a"])
  ]);

  await manager.runAvailable();

  assert.equal(
    (await manager.get("task_a")).status,
    STATUS.FAILED
  );

  assert.equal(
    (await manager.get("task_b")).status,
    STATUS.SKIPPED
  );
});

test("recovery schedules interrupted tasks for retry", async () => {
  const store = new InMemoryTaskStore();

  const firstManager = createProductionTaskManager({
    store,
    handler: async () => null
  });

  const task = await firstManager.enqueue(taskInput("task_1"));

  await store.save({
    ...task,
    status: STATUS.RUNNING,
    attempts: 1
  });

  const secondManager = createProductionTaskManager({
    store,
    handler: async () => ({ recovered: true })
  });

  await secondManager.recover();

  const recovered = await secondManager.get("task_1");

  assert.equal(recovered.status, STATUS.RETRY_WAIT);

  await secondManager.runAvailable();

  const completed = await secondManager.get("task_1");

  assert.equal(completed.status, STATUS.COMPLETED);
});

test("manager respects maximum concurrency", async () => {
  let active = 0;
  let maximumActive = 0;

  const manager = createProductionTaskManager({
    maxConcurrent: 2,
    handler: async () => {
      active += 1;
      maximumActive = Math.max(maximumActive, active);

      await new Promise(resolve => setTimeout(resolve, 10));

      active -= 1;
    }
  });

  await manager.enqueueMany([
    taskInput("task_1"),
    taskInput("task_2"),
    taskInput("task_3"),
    taskInput("task_4")
  ]);

  await manager.runAvailable();

  assert.equal(maximumActive, 2);
  assert.equal(
    (await manager.list()).filter(
      task => task.status === STATUS.COMPLETED
    ).length,
    4
  );
});
