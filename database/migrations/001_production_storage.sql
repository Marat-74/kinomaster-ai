
BEGIN;

-- Migration registry
CREATE TABLE IF NOT EXISTS production_schema_migrations (
    version TEXT PRIMARY KEY,
    applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Main production task storage
CREATE TABLE IF NOT EXISTS production_tasks (
    id TEXT PRIMARY KEY,
    schema_version TEXT NOT NULL,
    project_id TEXT NOT NULL,
    task_type TEXT NOT NULL,
    status TEXT NOT NULL,

    idempotency_key TEXT NOT NULL,

    attempts INTEGER NOT NULL DEFAULT 0,
    max_attempts INTEGER NOT NULL DEFAULT 3,
    progress DOUBLE PRECISION NOT NULL DEFAULT 0,

    dependency_ids TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],

    worker_id TEXT,
    heartbeat_at TIMESTAMPTZ,
    lease_expires_at TIMESTAMPTZ,

    next_attempt_at TIMESTAMPTZ,
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,

    data JSONB NOT NULL,

    created_at TIMESTAMPTZ NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL,

    CONSTRAINT production_tasks_status_check
        CHECK (status IN (
            'pending',
            'ready',
            'running',
            'retry_wait',
            'completed',
            'failed',
            'cancel_requested',
            'cancelled',
            'skipped'
        )),

    CONSTRAINT production_tasks_attempts_check
        CHECK (attempts >= 0 AND max_attempts >= 1 AND attempts <= max_attempts),

    CONSTRAINT production_tasks_progress_check
        CHECK (progress >= 0 AND progress <= 100),

    CONSTRAINT production_tasks_data_check
        CHECK (jsonb_typeof(data) = 'object'),

    CONSTRAINT production_tasks_idempotency_unique
        UNIQUE (project_id, idempotency_key)
);

-- Queue lookup: tasks waiting to be claimed
CREATE INDEX IF NOT EXISTS production_tasks_queue_idx
    ON production_tasks (created_at, id)
    WHERE status IN ('pending', 'ready');

-- Expired worker leases
CREATE INDEX IF NOT EXISTS production_tasks_lease_idx
    ON production_tasks (lease_expires_at)
    WHERE status IN ('running', 'cancel_requested');

-- Tasks waiting for retry
CREATE INDEX IF NOT EXISTS production_tasks_retry_idx
    ON production_tasks (next_attempt_at)
    WHERE status = 'retry_wait';

-- Project task history
CREATE INDEX IF NOT EXISTS production_tasks_project_idx
    ON production_tasks (project_id, created_at DESC);

-- Immutable production event journal
CREATE TABLE IF NOT EXISTS production_events (
    id TEXT PRIMARY KEY,
    schema_version TEXT NOT NULL,

    project_id TEXT NOT NULL,
    event_type TEXT NOT NULL,
    entity_id TEXT NOT NULL,

    occurred_at TIMESTAMPTZ NOT NULL,
    payload JSONB NOT NULL DEFAULT '{}'::JSONB,
    data JSONB NOT NULL,

    created_at TIMESTAMPTZ NOT NULL,

    CONSTRAINT production_events_type_check
        CHECK (event_type IN (
            'created',
            'ready',
            'started',
            'progress',
            'retry_scheduled',
            'completed',
            'failed',
            'cancel_requested',
            'cancelled',
            'skipped',
            'recovered',
            'provider_submitted',
            'provider_updated',
            'asset_created',
            'quality_checked',
            'export_created',
            'budget_decided'
        )),

    CONSTRAINT production_events_payload_check
        CHECK (jsonb_typeof(payload) = 'object'),

    CONSTRAINT production_events_data_check
        CHECK (jsonb_typeof(data) = 'object')
);

-- Event history by project
CREATE INDEX IF NOT EXISTS production_events_project_idx
    ON production_events (project_id, occurred_at, id);

-- Event history by task or other entity
CREATE INDEX IF NOT EXISTS production_events_entity_idx
    ON production_events (project_id, entity_id, occurred_at, id);

-- Prevent modification or deletion of event history
CREATE OR REPLACE FUNCTION prevent_production_event_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION
        'Production events are immutable and cannot be changed or deleted';
END;
$$;

DROP TRIGGER IF EXISTS production_events_immutable_trigger
    ON production_events;

CREATE TRIGGER production_events_immutable_trigger
    BEFORE UPDATE OR DELETE ON production_events
    FOR EACH ROW
    EXECUTE FUNCTION prevent_production_event_mutation();

-- Record this migration
INSERT INTO production_schema_migrations (version)
VALUES ('001_production_storage')
ON CONFLICT (version) DO NOTHING;

COMMIT;
