
function clone(value) {
  return structuredClone(value);
}

function toJsonObject(value, label) {
  const serialized = JSON.stringify(value);

  if (serialized === undefined) {
    throw new Error(`${label} must be JSON-compatible`);
  }

  const parsed = JSON.parse(serialized);

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error(`${label} must be a JSON object`);
  }

  return parsed;
}

function matchesFilters(event, filters = {}) {
  if (filters.projectId && event.projectId !== filters.projectId) {
    return false;
  }

  if (filters.entityId && event.entityId !== filters.entityId) {
    return false;
  }

  return true;
}

/**
 * PostgreSQL-backed store for ProductionTaskManager.
 *
 * The adapter accepts a pg-compatible Pool instance.
 * It does not import or configure a database driver itself.
 *
 * Every store transaction:
 * 1. Opens a PostgreSQL transaction.
 * 2. Acquires a database-wide advisory transaction lock.
 * 3. Loads task records.
 * 4. Runs the manager callback.
 * 5. Saves changed tasks and appends events.
 * 6. Commits everything together or rolls everything back.
 */
export class PostgresTaskStore {
  constructor(options = {}) {
    const {
      pool,
      advisoryLockKey1 = 1935897198,
      advisoryLockKey2 = 1413827651
    } = options;

    if (!pool || typeof pool.connect !== "function") {
      throw new Error("A PostgreSQL-compatible pool is required");
    }

    for (const [name, value] of Object.entries({
      advisoryLockKey1,
      advisoryLockKey2
    })) {
      if (!Number.isInteger(value)) {
        throw new Error(`${name} must be an integer`);
      }
    }

    this.pool = pool;
    this.advisoryLockKey1 = advisoryLockKey1;
    this.advisoryLockKey2 = advisoryLockKey2;
  }

  async transact(callback) {
    if (typeof callback !== "function") {
      throw new Error("transact requires a callback");
    }

    const client = await this.pool.connect();

    try {
      await client.query("BEGIN");

      // Serialize manager transactions across all application instances
      // using the same PostgreSQL database and lock keys.
      await client.query(
        "SELECT pg_advisory_xact_lock($1, $2)",
        [this.advisoryLockKey1, this.advisoryLockKey2]
      );

      const taskResult = await client.query(
        "SELECT id, data FROM production_tasks ORDER BY created_at, id"
      );

      const tasks = new Map();

      for (const row of taskResult.rows) {
        const task = toJsonObject(row.data, "Stored task");
        tasks.set(row.id, task);
      }

      const changedTaskIds = new Set();
      const appendedEvents = [];

      const tx = {
        getTask: id => {
          const task = tasks.get(id);
          return task ? clone(task) : null;
        },

        listTasks: () => [...tasks.values()].map(clone),

        putTask: task => {
          if (!task || typeof task.id !== "string" || !task.id) {
            throw new Error("putTask requires a task with a valid ID");
          }

          const copy = toJsonObject(task, "Task");
          tasks.set(copy.id, copy);
          changedTaskIds.add(copy.id);
        },

        appendEvent: event => {
          const copy = toJsonObject(event, "Production event");

          if (typeof copy.id !== "string" || !copy.id) {
            throw new Error("Production event requires a valid ID");
          }

          if (appendedEvents.some(item => item.id === copy.id)) {
            throw new Error(`Duplicate event ID in transaction: ${copy.id}`);
          }

          appendedEvents.push(copy);
        },

        listEvents: async (filters = {}) => {
          const values = [];
          const conditions = [];

          if (filters.projectId) {
            values.push(filters.projectId);
            conditions.push(`project_id = $${values.length}`);
          }

          if (filters.entityId) {
            values.push(filters.entityId);
            conditions.push(`entity_id = $${values.length}`);
          }

          const where = conditions.length
            ? `WHERE ${conditions.join(" AND ")}`
            : "";

          const result = await client.query(
            `SELECT data
             FROM production_events
             ${where}
             ORDER BY occurred_at, created_at, id`,
            values
          );

          const stored = result.rows.map(row =>
            toJsonObject(row.data, "Stored event")
          );

          const pending = appendedEvents
            .filter(event => matchesFilters(event, filters));

          return [...stored, ...pending].map(clone);
        }
      };

      const result = await callback(tx);

      // Save changed tasks. The JSONB record is the authoritative
      // representation; indexed columns support database queries.
      for (const id of changedTaskIds) {
        const task = tasks.get(id);

        if (!task) {
          throw new Error(`Changed task disappeared: ${id}`);
        }

        const data = toJsonObject(task, "Task");

        await client.query(
          `INSERT INTO production_tasks (
             id,
             schema_version,
             project_id,
             task_type,
             status,
             idempotency_key,
             attempts,
             max_attempts,
             progress,
             dependency_ids,
             worker_id,
             heartbeat_at,
             lease_expires_at,
             next_attempt_at,
             started_at,
             completed_at,
             data,
             created_at,
             updated_at
           )
           VALUES (
             $1, $2, $3, $4, $5, $6, $7, $8, $9,
             $10, $11, $12, $13, $14, $15, $16,
             $17::jsonb, $18, $19
           )
           ON CONFLICT (id) DO UPDATE SET
             schema_version = EXCLUDED.schema_version,
             project_id = EXCLUDED.project_id,
             task_type = EXCLUDED.task_type,
             status = EXCLUDED.status,
             idempotency_key = EXCLUDED.idempotency_key,
             attempts = EXCLUDED.attempts,
             max_attempts = EXCLUDED.max_attempts,
             progress = EXCLUDED.progress,
             dependency_ids = EXCLUDED.dependency_ids,
             worker_id = EXCLUDED.worker_id,
             heartbeat_at = EXCLUDED.heartbeat_at,
             lease_expires_at = EXCLUDED.lease_expires_at,
             next_attempt_at = EXCLUDED.next_attempt_at,
             started_at = EXCLUDED.started_at,
             completed_at = EXCLUDED.completed_at,
             data = EXCLUDED.data,
             created_at = EXCLUDED.created_at,
             updated_at = EXCLUDED.updated_at`,
          [
            data.id,
            data.schemaVersion,
            data.projectId,
            data.type,
            data.status,
            data.idempotencyKey,
            data.attempts,
            data.maxAttempts,
            data.progress,
            data.dependencyIds,
            data.workerId ?? null,
            data.heartbeatAt ?? null,
            data.leaseExpiresAt ?? null,
            data.nextAttemptAt ?? null,
            data.startedAt ?? null,
            data.completedAt ?? null,
            JSON.stringify(data),
            data.createdAt,
            data.updatedAt
          ]
        );
      }

      // Events are append-only. They are never updated or deleted here.
      for (const event of appendedEvents) {
        const data = toJsonObject(event, "Production event");
        const payload = toJsonObject(
          data.payload ?? {},
          "Production event payload"
        );

        await client.query(
          `INSERT INTO production_events (
             id,
             schema_version,
             project_id,
             event_type,
             entity_id,
             occurred_at,
             payload,
             data,
             created_at
           )
           VALUES (
             $1, $2, $3, $4, $5, $6,
             $7::jsonb, $8::jsonb, $9
           )`,
          [
            data.id,
            data.schemaVersion,
            data.projectId,
            data.eventType,
            data.entityId,
            data.occurredAt,
            JSON.stringify(payload),
            JSON.stringify(data),
            data.createdAt
          ]
        );
      }

      await client.query("COMMIT");
      return clone(result);
    } catch (error) {
      try {
        await client.query("ROLLBACK");
      } catch {
        // Preserve the original transaction error.
      }

      throw error;
    } finally {
      client.release();
    }
  }
}
