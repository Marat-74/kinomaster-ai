
import { ProductionTaskManager } from "./production-task-manager.js";
import { PostgresTaskStore } from "./postgres-task-store.js";

/**
 * Creates ProductionTaskManager with PostgreSQL persistence.
 *
 * The caller supplies an already configured pg-compatible pool.
 * This module does not create database connections or load secrets.
 */
export function createPostgresProductionTaskManager(options = {}) {
  const {
    pool,
    managerOptions = {},
    storeOptions = {}
  } = options;

  if (!pool || typeof pool.connect !== "function") {
    throw new Error("A PostgreSQL-compatible pool is required");
  }

  const store = new PostgresTaskStore({
    pool,
    ...storeOptions
  });

  return new ProductionTaskManager({
    ...managerOptions,
    store
  });
}
