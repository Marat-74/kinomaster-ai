
import {
  createProductionTaskRecord,
  validateProductionTaskRecord,
  validateDependencyGraph,
  PRODUCTION_TASK_STATUSES
} from "./production-contracts.js";

const STATUS = PRODUCTION_TASK_STATUSES;

function clone(value) {
  return structuredClone(value);
}

function toIso(clock) {
  const value = clock();

  const date = value instanceof Date
    ? value
    : new Date(value);

  if (!Number.isFinite(date.getTime())) {
    throw new Error("Clock returned an invalid date");
  }

  return date.toISOString();
}

function jsonClone(value) {
  const serialized = JSON.stringify(value);

  if (serialized === undefined) {
    throw new Error("Task result must be JSON-compatible");
  }

  return JSON.parse(serialized);
}

function validateTask(task) {
  const result = validateProductionTaskRecord(task);

  if (!result.valid) {
    throw new Error(
      `Invalid production task: ${result.errors.join("; ")}`
    );
  }

  if (!Number.isInteger(task.attempts) || task.attempts < 0) {
    throw new Error("Task attempts must be a non-negative integer");
  }

  if (!Number.isInteger(task.maxAttempts) || task.maxAttempts < 1) {
    throw new Error("Task maxAttempts must be a positive integer");
  }

  return task;
}

export class InMemoryTaskStore {
  constructor(initialTasks = []) {
    this.tasks = new Map(
      initialTasks.map(task => [task.id, clone(task)])
    );
  }

  async loadAll() {
    return [...this.tasks.values()].map(clone);
  }

  async save(task) {
    this.tasks.set(task.id, clone(task));
  }
}

export class ProductionTaskManager {
  constructor(options = {}) {
    const {
      handler,
      store = new InMemoryTaskStore(),
      maxConcurrent = 1,
      baseRetryDelayMs = 1000,
      maxRetryDelayMs = 60000,
      clock = () => new Date(),
      onEvent = null
    } = options;

    if (typeof handler !== "function") {
      throw new Error("A task handler function is required");
    }

    if (!Number.isInteger(maxConcurrent) || maxConcurrent < 1) {
      throw new Error("maxConcurrent must be a positive integer");
    }

    if (!Number.isFinite(baseRetryDelayMs) || baseRetryDelayMs < 0) {
      throw new Error("baseRetryDelayMs must be non-negative");
    }

    if (!Number.isFinite(maxRetryDelayMs) || maxRetryDelayMs < 0) {
      throw new Error("maxRetryDelayMs must be non-negative");
    }

    if (
      typeof store.loadAll !== "function"
      || typeof store.save !== "function"
    ) {
      throw new Error("Store must implement loadAll() and save()");
    }

    this.handler = handler;
    this.store = store;
    this.maxConcurrent = maxConcurrent;
    this.baseRetryDelayMs = baseRetryDelayMs;
    this.maxRetryDelayMs = maxRetryDelayMs;
    this.clock = clock;
    this.onEvent = onEvent;

    this.tasks = new Map();
    this.controllers = new Map();

    this.initialized = false;
    this.initializing = null;
    this.pumpPromise = null;
  }

  async initialize() {
    if (this.initialized) return this;

    if (this.initializing) {
      return this.initializing;
    }

    this.initializing = (async () => {
      const records = await this.store.loadAll();

      if (!Array.isArray(records)) {
        throw new Error("Store loadAll() must return an array");
      }

      for (const record of records) {
        validateTask(record);

        if (this.tasks.has(record.id)) {
          throw new Error(`Duplicate stored task ID: ${record.id}`);
        }

        this.tasks.set(record.id, clone(record));
      }

      this.initialized = true;
      return this;
    })();

    try {
      return await this.initializing;
    } finally {
      this.initializing = null;
    }
  }

  async _emit(type, task, details = {}) {
    if (typeof this.onEvent !== "function") return;

    try {
      await this.onEvent({
        type,
        task: clone(task),
        details: clone(details),
        occurredAt: toIso(this.clock)
      });
    } catch {
      // Event listeners must not break task execution.
    }
  }

  async _saveTask(task, eventType = null, details = {}) {
    const next = {
      ...task,
      updatedAt: toIso(this.clock)
    };

    validateTask(next);

    await this.store.save(next);
    this.tasks.set(next.id, clone(next));

    if (eventType) {
      await this._emit(eventType, next, details);
    }

    return clone(next);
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

    const additions = [];
    const results = [];
    const idempotency = new Map();

    for (const task of this.tasks.values()) {
      idempotency.set(
        `${task.projectId}:${task.idempotencyKey}`,
        task
      );
    }

    for (const input of inputs) {
      const record = createProductionTaskRecord({
        ...input,
        status: STATUS.PENDING
      });

      validateTask(record);

      const key = `${record.projectId}:${record.idempotencyKey}`;
      const existing = idempotency.get(key);

      if (existing) {
        results.push(clone(existing));
        continue;
      }

      if (
        this.tasks.has(record.id)
        || additions.some(item => item.id === record.id)
      ) {
        throw new Error(`Duplicate task ID: ${record.id}`);
      }

      idempotency.set(key, record);
      additions.push(record);
      results.push(record);
    }

    const combined = [
      ...this.tasks.values(),
      ...additions
    ];

    const graph = validateDependencyGraph(
      combined,
      combined.flatMap(task =>
        task.dependencyIds.map(dependsOnTaskId => ({
          taskId: task.id,
          dependsOnTaskId
        }))
      )
    );

    if (!graph.valid) {
      throw new Error(
        `Invalid task dependency graph: ${graph.errors.join("; ")}`
      );
    }

    for (const task of additions) {
      for (const dependencyId of task.dependencyIds) {
        const dependency = combined.find(
          item => item.id === dependencyId
        );

        if (dependency.projectId !== task.projectId) {
          throw new Error(
            "A task can only depend on tasks in the same project"
          );
        }
      }
    }

    for (const task of additions) {
      await this._saveTask(task, "created");
    }

    return results.map(task => clone(
      this.tasks.get(task.id) ?? task
    ));
  }

  async get(taskId) {
    await this.initialize();

    const task = this.tasks.get(taskId);
    return task ? clone(task) : null;
  }

  async list(filters = {}) {
    await this.initialize();

    return [...this.tasks.values()]
      .filter(task => {
        if (
          filters.projectId
          && task.projectId !== filters.projectId
        ) {
          return false;
        }

        if (filters.status && task.status !== filters.status) {
          return false;
        }

        if (filters.type && task.type !== filters.type) {
          return false;
        }

        return true;
      })
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map(clone);
  }

  _dependencies(task) {
    return task.dependencyIds.map(id => this.tasks.get(id));
  }

  async _refreshBlockedTasks() {
    for (const task of this.tasks.values()) {
      if (
        ![
          STATUS.PENDING,
          STATUS.READY,
          STATUS.RETRY_WAIT
        ].includes(task.status)
      ) {
        continue;
      }

      const dependencies = this._dependencies(task);

      if (dependencies.some(item => !item)) {
        throw new Error(`Missing dependency for task ${task.id}`);
      }

      const blocked = dependencies.some(item =>
        [
          STATUS.FAILED,
          STATUS.CANCELLED,
          STATUS.SKIPPED
        ].includes(item.status)
      );

      if (blocked) {
        await this._saveTask(
          { ...task, status: STATUS.SKIPPED },
          "skipped",
          { reason: "dependency_failed_or_cancelled" }
        );
        continue;
      }

      const allCompleted = dependencies.every(
        item => item.status === STATUS.COMPLETED
      );

      if (
        allCompleted
        && task.status === STATUS.PENDING
      ) {
        await this._saveTask(
          { ...task, status: STATUS.READY },
          "ready"
        );
      }
    }
  }

  _isDue(task) {
    if (!task.nextAttemptAt) return true;

    return Date.parse(task.nextAttemptAt) <=
      new Date(toIso(this.clock)).getTime();
  }

  _canRun(task) {
    if (
      ![
        STATUS.PENDING,
        STATUS.READY,
        STATUS.RETRY_WAIT
      ].includes(task.status)
    ) {
      return false;
    }

    if (!this._isDue(task)) return false;

    return this._dependencies(task).every(
      dependency => dependency?.status === STATUS.COMPLETED
    );
  }

  async _claim(task) {
    const now = toIso(this.clock);
    const controller = new AbortController();

    const next = {
      ...task,
      status: STATUS.RUNNING,
      attempts: task.attempts + 1,
      startedAt: task.startedAt ?? now,
      nextAttemptAt: undefined
    };

    // Remove undefined fields before persistence.
    delete next.nextAttemptAt;

    const saved = await this._saveTask(next, "started");

    this.controllers.set(saved.id, controller);

    return {
      task: saved,
      controller
    };
  }

  _retryDelay(attempt) {
    const delay = this.baseRetryDelayMs * (2 ** Math.max(0, attempt - 1));

    return Math.min(delay, this.maxRetryDelayMs);
  }

  async _execute(claim) {
    const { task, controller } = claim;

    try {
      const result = await this.handler(
        clone(task),
        { signal: controller.signal }
      );

      const current = this.tasks.get(task.id);

      if (
        controller.signal.aborted
        || current.status === STATUS.CANCEL_REQUESTED
      ) {
        await this._saveTask(
          {
            ...current,
            status: STATUS.CANCELLED,
            completedAt: toIso(this.clock)
          },
          "cancelled"
        );

        return;
      }

      const next = {
        ...current,
        status: STATUS.COMPLETED,
        progress: 100,
        completedAt: toIso(this.clock)
      };

      if (result !== undefined) {
        next.result = jsonClone(result);
      }

      await this._saveTask(next, "completed");
    } catch (error) {
      const current = this.tasks.get(task.id);

      if (
        controller.signal.aborted
        || current.status === STATUS.CANCEL_REQUESTED
      ) {
        await this._saveTask(
          {
            ...current,
            status: STATUS.CANCELLED,
            completedAt: toIso(this.clock)
          },
          "cancelled"
        );

        return;
      }

      const retryable = error?.retryable === true;
      const canRetry = retryable && current.attempts < current.maxAttempts;

      const message = String(
        error?.message ?? "Unknown task error"
      ).slice(0, 2000);

      if (canRetry) {
        const delay = this._retryDelay(current.attempts);
        const nextAttemptAt = new Date(
          new Date(toIso(this.clock)).getTime() + delay
        ).toISOString();

        await this._saveTask(
          {
            ...current,
            status: STATUS.RETRY_WAIT,
            nextAttemptAt,
            lastError: {
              message,
              retryable: true
            }
          },
          "retry_scheduled",
          { nextAttemptAt }
        );
      } else {
        await this._saveTask(
          {
            ...current,
            status: STATUS.FAILED,
            lastError: {
              message,
              retryable
            },
            completedAt: toIso(this.clock)
          },
          "failed"
        );
      }
    } finally {
      this.controllers.delete(task.id);
    }
  }

  runAvailable() {
    if (this.pumpPromise) return this.pumpPromise;

    this.pumpPromise = this._runAvailable()
      .finally(() => {
        this.pumpPromise = null;
      });

    return this.pumpPromise;
  }

  async _runAvailable() {
    await this.initialize();

    while (true) {
      await this._refreshBlockedTasks();

      const availableSlots =
        this.maxConcurrent - this.controllers.size;

      if (availableSlots <= 0) break;

      const candidates = [...this.tasks.values()]
        .filter(task => this._canRun(task))
        .slice(0, availableSlots);

      if (candidates.length === 0) break;

      const claims = [];

      for (const candidate of candidates) {
        claims.push(await this._claim(candidate));
      }

      await Promise.all(claims.map(claim => this._execute(claim)));
    }

    return this.list();
  }

  async cancel(taskId) {
    await this.initialize();

    const task = this.tasks.get(taskId);

    if (!task) {
      throw new Error(`Task not found: ${taskId}`);
    }

    if (
      [
        STATUS.COMPLETED,
        STATUS.FAILED,
        STATUS.CANCELLED,
        STATUS.SKIPPED
      ].includes(task.status)
    ) {
      return clone(task);
    }

    if (task.status === STATUS.RUNNING) {
      const saved = await this._saveTask(
        {
          ...task,
          status: STATUS.CANCEL_REQUESTED
        },
        "cancel_requested"
      );

      this.controllers.get(taskId)?.abort();

      return saved;
    }

    return this._saveTask(
      {
        ...task,
        status: STATUS.CANCELLED,
        completedAt: toIso(this.clock)
      },
      "cancelled"
    );
  }

  async recover() {
    await this.initialize();

    for (const task of this.tasks.values()) {
      if (task.status === STATUS.CANCEL_REQUESTED) {
        await this._saveTask(
          {
            ...task,
            status: STATUS.CANCELLED,
            completedAt: toIso(this.clock)
          },
          "recovered",
          { result: "cancelled_after_restart" }
        );
        continue;
      }

      if (task.status !== STATUS.RUNNING) continue;

      if (task.attempts < task.maxAttempts) {
        await this._saveTask(
          {
            ...task,
            status: STATUS.RETRY_WAIT,
            nextAttemptAt: toIso(this.clock),
            lastError: {
              message: "Recovered after interrupted execution",
              retryable: true
            }
          },
          "recovered",
          { result: "scheduled_for_retry" }
        );
      } else {
        await this._saveTask(
          {
            ...task,
            status: STATUS.FAILED,
            completedAt: toIso(this.clock),
            lastError: {
              message: "Execution interrupted and retry limit reached",
              retryable: false
            }
          },
          "recovered",
          { result: "retry_limit_reached" }
        );
      }
    }

    return this.list();
  }
}

export function createProductionTaskManager(options) {
  return new ProductionTaskManager(options);
}
