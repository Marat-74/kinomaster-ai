
import { randomUUID } from "node:crypto";

import {
  createProductionTaskRecord,
  createProductionEvent,
  validateProductionTaskRecord,
  validateDependencyGraph,
  PRODUCTION_TASK_STATUSES as STATUS
} from "./production-contracts.js";

function clone(value) {
  return structuredClone(value);
}

function nowIso(clock) {
  const value = clock();
  const date = value instanceof Date ? value : new Date(value);

  if (!Number.isFinite(date.getTime())) {
    throw new Error("Clock returned an invalid date");
  }

  return date.toISOString();
}

function stableJson(value) {
  if (Array.isArray(value)) {
    return `[${value.map(stableJson).join(",")}]`;
  }

  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map(
      key => `${JSON.stringify(key)}:${stableJson(value[key])}`
    ).join(",")}}`;
  }

  return JSON.stringify(value);
}

function fingerprint(task) {
  return stableJson({
    projectId: task.projectId,
    type: task.type,
    dependencyIds: [...task.dependencyIds].sort(),
    payload: task.payload ?? null,
    config: task.config ?? null,
    maxAttempts: task.maxAttempts
  });
}

function validateTask(task) {
  const result = validateProductionTaskRecord(task);

  if (!result.valid) {
    throw new Error(`Invalid production task: ${result.errors.join("; ")}`);
  }

  if (!Number.isInteger(task.attempts) || task.attempts < 0) {
    throw new Error("Task attempts must be a non-negative integer");
  }

  if (!Number.isInteger(task.maxAttempts) || task.maxAttempts < 1) {
    throw new Error("Task maxAttempts must be a positive integer");
  }

  return task;
}

function isTerminal(status) {
  return [
    STATUS.COMPLETED,
    STATUS.FAILED,
    STATUS.CANCELLED,
    STATUS.SKIPPED
  ].includes(status);
}

function assertStore(store) {
  if (!store || typeof store.transact !== "function") {
    throw new Error(
      "Store must implement transact(callback) with atomic transaction semantics"
    );
  }
}

/*
 * Store transaction contract:
 *
 * transact(async tx => {
 *   tx.getTask(id)
 *   tx.listTasks()
 *   tx.putTask(task)
 *   tx.appendEvent(event)
 *   tx.listEvents(filters)
 * })
 *
 * A production database adapter MUST implement transact atomically:
 * task updates, claims and event appends must commit or roll back together.
 */

export class InMemoryTaskStore {
  constructor(initialTasks = [], initialEvents = []) {
    this.tasks = new Map(initialTasks.map(task => [task.id, clone(task)]));
    this.events = initialEvents.map(clone);
    this.lock = Promise.resolve();
  }

  async transact(callback) {
    const previous = this.lock;
    let release;

    this.lock = new Promise(resolve => {
      release = resolve;
    });

    await previous;

    const tasksCopy = new Map(
      [...this.tasks.entries()].map(([id, task]) => [id, clone(task)])
    );
    const eventsCopy = this.events.map(clone);

    const tx = {
      getTask: id => {
        const task = tasksCopy.get(id);
        return task ? clone(task) : null;
      },

      listTasks: () => [...tasksCopy.values()].map(clone),

      putTask: task => {
        tasksCopy.set(task.id, clone(task));
      },

      appendEvent: event => {
        eventsCopy.push(clone(event));
      },

      listEvents: filters => eventsCopy
        .filter(event => !filters?.projectId || event.projectId === filters.projectId)
        .filter(event => !filters?.entityId || event.entityId === filters.entityId)
        .map(clone)
    };

    try {
      const result = await callback(tx);
      this.tasks = tasksCopy;
      this.events = eventsCopy;
      return clone(result);
    } finally {
      release();
    }
  }
}

export class ProductionTaskManager {
  constructor(options = {}) {
    const {
      handler,
      store = new InMemoryTaskStore(),
      workerId = `worker_${randomUUID()}`,
      maxConcurrent = 1,
      leaseDurationMs = 60000,
      baseRetryDelayMs = 1000,
      maxRetryDelayMs = 60000,
      clock = () => new Date(),
      onEvent = null
    } = options;

    if (typeof handler !== "function") {
      throw new Error("A task handler function is required");
    }

    assertStore(store);

    for (const [name, value] of Object.entries({
      maxConcurrent,
      leaseDurationMs
    })) {
      if (!Number.isInteger(value) || value < 1) {
        throw new Error(`${name} must be a positive integer`);
      }
    }

    if (!Number.isFinite(baseRetryDelayMs) || baseRetryDelayMs < 0) {
      throw new Error("baseRetryDelayMs must be non-negative");
    }

    if (!Number.isFinite(maxRetryDelayMs) || maxRetryDelayMs < 0) {
      throw new Error("maxRetryDelayMs must be non-negative");
    }

    this.handler = handler;
    this.store = store;
    this.workerId = workerId;
    this.maxConcurrent = maxConcurrent;
    this.leaseDurationMs = leaseDurationMs;
    this.baseRetryDelayMs = baseRetryDelayMs;
    this.maxRetryDelayMs = maxRetryDelayMs;
    this.clock = clock;
    this.onEvent = onEvent;

    this.controllers = new Map();
    this.initialized = false;
    this.initializing = null;
    this.pumpPromise = null;
  }

  async initialize() {
    if (this.initialized) return this;
    if (this.initializing) return this.initializing;

    this.initializing = this.store.transact(tx => {
      for (const task of tx.listTasks()) validateTask(task);
      return true;
    }).then(() => {
      this.initialized = true;
      return this;
    });

    try {
      return await this.initializing;
    } finally {
      this.initializing = null;
    }
  }

  async _event(tx, type, task, payload = {}) {
    const event = createProductionEvent({
      projectId: task.projectId,
      eventType: type,
      entityId: task.id,
      payload,
      occurredAt: nowIso(this.clock)
    });

    tx.appendEvent(event);
    return event;
  }

  async _save(tx, task, eventType = null, payload = {}) {
    const next = {
      ...task,
      updatedAt: nowIso(this.clock)
    };

    validateTask(next);
    tx.putTask(next);

    if (eventType) {
      await this._event(tx, eventType, next, payload);
    }

    return next;
  }

  async _notify(event) {
    if (typeof this.onEvent !== "function") return;

    try {
      await this.onEvent(clone(event));
    } catch {
      // External notification failures must not roll back committed tasks.
    }
  }

  async enqueue(input) {
    const records = await this.enqueueMany([input]);
    return records[0];
  }

  async enqueueMany(inputs) {
    await this.initialize();

    if (!Array.isArray(inputs) || inputs.length === 0) {
      throw new Error("enqueueMany requires a non-empty array");
    }

    const notifications = [];

    const result = await this.store.transact(async tx => {
      const existingTasks = tx.listTasks();
      const byId = new Map(existingTasks.map(task => [task.id, task]));
      const byKey = new Map();

      for (const task of existingTasks) {
        byKey.set(
          JSON.stringify([task.projectId, task.idempotencyKey]),
          task
        );
      }

      const additions = [];
      const results = [];

      for (const input of inputs) {
        const record = createProductionTaskRecord({
          ...input,
          status: STATUS.PENDING
        });

        validateTask(record);

        const key = JSON.stringify([
          record.projectId,
          record.idempotencyKey
        ]);

        const existing = byKey.get(key);

        if (existing) {
          if (fingerprint(existing) !== fingerprint(record)) {
            const error = new Error(
              `Idempotency conflict for key ${record.idempotencyKey}`
            );
            error.code = "IDEMPOTENCY_CONFLICT";
            throw error;
          }

          results.push(existing);
          continue;
        }

        if (byId.has(record.id) || additions.some(item => item.id === record.id)) {
          throw new Error(`Duplicate task ID: ${record.id}`);
        }

        byId.set(record.id, record);
        byKey.set(key, record);
        additions.push(record);
        results.push(record);
      }

      const combined = [...byId.values()];

      const graph = validateDependencyGraph(
        combined,
        combined.flatMap(task => task.dependencyIds.map(dependsOnTaskId => ({
          taskId: task.id,
          dependsOnTaskId
        })))
      );

      if (!graph.valid) {
        throw new Error(
          `Invalid task dependency graph: ${graph.errors.join("; ")}`
        );
      }

      for (const task of additions) {
        for (const dependencyId of task.dependencyIds) {
          const dependency = byId.get(dependencyId);

          if (dependency.projectId !== task.projectId) {
            throw new Error(
              "A task can only depend on tasks in the same project"
            );
          }
        }
      }

      for (const task of additions) {
        await this._save(tx, task, "created");
        notifications.push({
          type: "created",
          task: clone(task)
        });
      }

      return results;
    });

    for (const event of notifications) await this._notify(event);
    return result;
  }

  async get(taskId) {
    await this.initialize();
    return this.store.transact(tx => tx.getTask(taskId));
  }

  async list(filters = {}) {
    await this.initialize();

    return this.store.transact(tx => tx.listTasks()
      .filter(task => !filters.projectId || task.projectId === filters.projectId)
      .filter(task => !filters.status || task.status === filters.status)
      .filter(task => !filters.type || task.type === filters.type)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt)));
  }

  async listEvents(filters = {}) {
    await this.initialize();
    return this.store.transact(tx => tx.listEvents(filters));
  }

  _retryDelay(attempt) {
    return Math.min(
      this.baseRetryDelayMs * (2 ** Math.max(0, attempt - 1)),
      this.maxRetryDelayMs
    );
  }

  async _refreshDependencies() {
    const notifications = [];

    await this.store.transact(async tx => {
      const tasks = tx.listTasks();
      const byId = new Map(tasks.map(task => [task.id, task]));

      for (const task of tasks) {
        if (![STATUS.PENDING, STATUS.READY, STATUS.RETRY_WAIT].includes(task.status)) {
          continue;
        }

        const dependencies = task.dependencyIds.map(id => byId.get(id));

        if (dependencies.some(item => !item)) {
          throw new Error(`Missing dependency for task ${task.id}`);
        }

        if (dependencies.some(item => [
          STATUS.FAILED,
          STATUS.CANCELLED,
          STATUS.SKIPPED
        ].includes(item.status))) {
          const next = await this._save(
            tx,
            { ...task, status: STATUS.SKIPPED },
            "skipped",
            { reason: "dependency_failed_or_cancelled" }
          );

          notifications.push({ type: "skipped", task: next });
          continue;
        }

        if (
          task.status === STATUS.PENDING
          && dependencies.every(item => item.status === STATUS.COMPLETED)
        ) {
          const next = await this._save(
            tx,
            { ...task, status: STATUS.READY },
            "ready"
          );

          notifications.push({ type: "ready", task: next });
        }
      }
    });

    for (const item of notifications) await this._notify(item);
  }

  async processDueRetries() {
    await this.initialize();

    const now = Date.parse(nowIso(this.clock));
    const notifications = [];

    await this.store.transact(async tx => {
      for (const task of tx.listTasks()) {
        if (
          task.status !== STATUS.RETRY_WAIT
          || !task.nextAttemptAt
          || Date.parse(task.nextAttemptAt) > now
        ) {
          continue;
        }

        const next = { ...task, status: STATUS.READY };
        delete next.nextAttemptAt;

        const saved = await this._save(tx, next, "ready", {
          reason: "retry_time_reached"
        });

        notifications.push({ type: "ready", task: saved });
      }
    });

    for (const item of notifications) await this._notify(item);
    return this.list({ status: STATUS.READY });
  }

  async _claimNext() {
    let notification = null;

    const claimed = await this.store.transact(async tx => {
      const tasks = tx.listTasks();
      const byId = new Map(tasks.map(task => [task.id, task]));

      const candidates = tasks
        .filter(task => [STATUS.PENDING, STATUS.READY].includes(task.status))
        .filter(task => task.dependencyIds.every(
          id => byId.get(id)?.status === STATUS.COMPLETED
        ))
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

      const task = candidates[0];
      if (!task) return null;

      const now = nowIso(this.clock);
      const leaseExpiresAt = new Date(
        Date.parse(now) + this.leaseDurationMs
      ).toISOString();

      const next = {
        ...task,
        status: STATUS.RUNNING,
        attempts: task.attempts + 1,
        startedAt: task.startedAt ?? now,
        workerId: this.workerId,
        heartbeatAt: now,
        leaseExpiresAt
      };

      delete next.nextAttemptAt;

      const saved = await this._save(tx, next, "started", {
        workerId: this.workerId,
        leaseExpiresAt
      });

      notification = { type: "started", task: saved };
      return saved;
    });

    if (notification) await this._notify(notification);
    if (!claimed) return null;

    const controller = new AbortController();
    this.controllers.set(claimed.id, controller);

    // Re-check cancellation after the local abort controller is registered.
    const current = await this.get(claimed.id);

    if (!current || current.status !== STATUS.RUNNING || current.workerId !== this.workerId) {
      controller.abort();
      this.controllers.delete(claimed.id);
      return null;
    }

    return { task: current, controller };
  }

  async _finishCancelled(taskId) {
    let notification = null;

    const saved = await this.store.transact(async tx => {
      const current = tx.getTask(taskId);
      if (!current || current.status !== STATUS.CANCEL_REQUESTED) return current;

      const next = {
        ...current,
        status: STATUS.CANCELLED,
        completedAt: nowIso(this.clock)
      };

      delete next.workerId;
      delete next.leaseExpiresAt;
      delete next.heartbeatAt;

      const result = await this._save(tx, next, "cancelled");
      notification = { type: "cancelled", task: result };
      return result;
    });

    if (notification) await this._notify(notification);
    return saved;
  }

  async _execute(claim) {
    const { task, controller } = claim;

    try {
      const result = await this.handler(clone(task), {
        signal: controller.signal,
        workerId: this.workerId,
        heartbeat: () => this.heartbeat(task.id),
        updateProgress: value => this.updateProgress(task.id, value)
      });

      const current = await this.get(task.id);

      if (controller.signal.aborted || current?.status === STATUS.CANCEL_REQUESTED) {
        await this._finishCancelled(task.id);
        return;
      }

      await this.store.transact(async tx => {
        const latest = tx.getTask(task.id);

        if (!latest || latest.status !== STATUS.RUNNING || latest.workerId !== this.workerId) {
          return;
        }

        const next = {
          ...latest,
          status: STATUS.COMPLETED,
          progress: 100,
          completedAt: nowIso(this.clock)
        };

        if (result !== undefined) {
          const serialized = JSON.stringify(result);
          if (serialized === undefined) {
            throw new Error("Task result must be JSON-compatible");
          }
          next.result = JSON.parse(serialized);
        }

        delete next.workerId;
        delete next.leaseExpiresAt;
        delete next.heartbeatAt;

        const saved = await this._save(tx, next, "completed");
        await this._notify({ type: "completed", task: saved });
      });
    } catch (error) {
      const current = await this.get(task.id);

      if (
        controller.signal.aborted
        || current?.status === STATUS.CANCEL_REQUESTED
      ) {
        await this._finishCancelled(task.id);
        return;
      }

      if (!current || current.status !== STATUS.RUNNING || current.workerId !== this.workerId) {
        return;
      }

      const retryable = error?.retryable === true;
      const canRetry = retryable && current.attempts < current.maxAttempts;
      const message = String(error?.message ?? "Unknown task error").slice(0, 2000);

      await this.store.transact(async tx => {
        const latest = tx.getTask(task.id);

        if (!latest || latest.status !== STATUS.RUNNING || latest.workerId !== this.workerId) {
          return;
        }

        let next;
        let eventType;
        let payload = {};

        if (canRetry) {
          const nextAttemptAt = new Date(
            Date.parse(nowIso(this.clock)) + this._retryDelay(latest.attempts)
          ).toISOString();

          next = {
            ...latest,
            status: STATUS.RETRY_WAIT,
            nextAttemptAt,
            lastError: { message, retryable: true }
          };

          eventType = "retry_scheduled";
          payload = { nextAttemptAt };
        } else {
          next = {
            ...latest,
            status: STATUS.FAILED,
            completedAt: nowIso(this.clock),
            lastError: { message, retryable }
          };

          eventType = "failed";
        }

        delete next.workerId;
        delete next.leaseExpiresAt;
        delete next.heartbeatAt;

        const saved = await this._save(tx, next, eventType, payload);
        await this._notify({ type: eventType, task: saved });
      });
    } finally {
      this.controllers.delete(task.id);
    }
  }

  async heartbeat(taskId) {
    await this.initialize();

    return this.store.transact(async tx => {
      const task = tx.getTask(taskId);

      if (
        !task
        || task.status !== STATUS.RUNNING
        || task.workerId !== this.workerId
      ) {
        return false;
      }

      const now = nowIso(this.clock);
      const next = {
        ...task,
        heartbeatAt: now,
        leaseExpiresAt: new Date(
          Date.parse(now) + this.leaseDurationMs
        ).toISOString()
      };

      await this._save(tx, next);
      return true;
    });
  }

  async updateProgress(taskId, progress, details = {}) {
    await this.initialize();

    if (!Number.isFinite(progress) || progress < 0 || progress > 100) {
      throw new Error("Progress must be between 0 and 100");
    }

    let notification = null;

    const saved = await this.store.transact(async tx => {
      const task = tx.getTask(taskId);

      if (
        !task
        || task.status !== STATUS.RUNNING
        || task.workerId !== this.workerId
      ) {
        throw new Error("Task is not owned by this worker");
      }

      if (progress < task.progress) {
        throw new Error("Task progress cannot move backwards");
      }

      const next = await this._save(
        tx,
        { ...task, progress },
        "progress",
        details
      );

      notification = { type: "progress", task: next, details };
      return next;
    });

    if (notification) await this._notify(notification);
    return saved;
  }

  runAvailable() {
    if (this.pumpPromise) return this.pumpPromise;

    this.pumpPromise = this._runAvailable().finally(() => {
      this.pumpPromise = null;
    });

    return this.pumpPromise;
  }

  async _runAvailable() {
    await this.initialize();

    // Keep the worker pool full while tasks are available. After each task
    // settles, refresh dependency states before claiming another task so
    // downstream tasks can run in the same runAvailable() call.
    const active = new Set();

    while (true) {
      await this.processDueRetries();
      await this._refreshDependencies();

      while (active.size < this.maxConcurrent) {
        const claim = await this._claimNext();
        if (!claim) break;

        let execution;
        execution = this._execute(claim).finally(() => {
          active.delete(execution);
        });
        active.add(execution);
      }

      if (active.size === 0) {
        break;
      }

      // Wait for one slot to become free, then refresh dependencies and
      // continue scheduling. Promise.race preserves concurrency without
      // waiting for the slowest task in the current batch.
      await Promise.race(active);
    }

    await this._refreshDependencies();
    return this.list();
  }

  async cancel(taskId) {
    await this.initialize();

    let notification = null;
    let shouldAbort = false;

    const saved = await this.store.transact(async tx => {
      const task = tx.getTask(taskId);

      if (!task) throw new Error(`Task not found: ${taskId}`);
      if (isTerminal(task.status)) return task;

      if (task.status === STATUS.RUNNING) {
        shouldAbort = true;

        const next = await this._save(
          tx,
          { ...task, status: STATUS.CANCEL_REQUESTED },
          "cancel_requested"
        );

        notification = { type: "cancel_requested", task: next };
        return next;
      }

      const next = {
        ...task,
        status: STATUS.CANCELLED,
        completedAt: nowIso(this.clock)
      };

      delete next.nextAttemptAt;

      const result = await this._save(tx, next, "cancelled");
      notification = { type: "cancelled", task: result };
      return result;
    });

    if (shouldAbort) this.controllers.get(taskId)?.abort();
    if (notification) await this._notify(notification);

    return saved;
  }

  async recover() {
    await this.initialize();

    const now = Date.parse(nowIso(this.clock));
    const notifications = [];

    await this.store.transact(async tx => {
      for (const task of tx.listTasks()) {
        if (task.status === STATUS.CANCEL_REQUESTED) {
          const next = {
            ...task,
            status: STATUS.CANCELLED,
            completedAt: nowIso(this.clock)
          };

          delete next.workerId;
          delete next.leaseExpiresAt;
          delete next.heartbeatAt;

          const saved = await this._save(tx, next, "recovered", {
            result: "cancelled_after_restart"
          });

          notifications.push({ type: "recovered", task: saved });
          continue;
        }

        if (task.status !== STATUS.RUNNING) continue;

        const leaseExpired = !task.leaseExpiresAt
          || Date.parse(task.leaseExpiresAt) <= now;

        if (!leaseExpired) continue;

        const canRetry = task.attempts < task.maxAttempts;

        const next = canRetry
          ? {
              ...task,
              status: STATUS.RETRY_WAIT,
              nextAttemptAt: nowIso(this.clock),
              lastError: {
                message: "Worker lease expired; execution may have been interrupted",
                retryable: true
              }
            }
          : {
              ...task,
              status: STATUS.FAILED,
              completedAt: nowIso(this.clock),
              lastError: {
                message: "Worker lease expired and retry limit was reached",
                retryable: false
              }
            };

        delete next.workerId;
        delete next.leaseExpiresAt;
        delete next.heartbeatAt;

        const saved = await this._save(tx, next, "recovered", {
          result: canRetry ? "scheduled_for_retry" : "retry_limit_reached"
        });

        notifications.push({ type: "recovered", task: saved });
      }
    });

    for (const item of notifications) await this._notify(item);
    return this.list();
  }
}

export function createProductionTaskManager(options) {
  return new ProductionTaskManager(options);
}

