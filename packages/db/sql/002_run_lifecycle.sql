-- Preserve existing definitions and run histories while adding standalone
-- agent runs and explicit cancellation.
ALTER TABLE agents ADD COLUMN task text NOT NULL DEFAULT '';
UPDATE agents SET task = instructions;

ALTER TABLE runs ADD COLUMN agent_id uuid REFERENCES agents (id);
CREATE INDEX runs_agent_idx ON runs (agent_id, queued_at DESC);
ALTER TABLE runs DROP CONSTRAINT runs_status_check;
ALTER TABLE runs ADD CONSTRAINT runs_status_check
	CHECK (status IN ('queued', 'running', 'done', 'failed', 'needs_input', 'cancelled'));

CREATE FUNCTION notify_run_cancelled() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
	IF NEW.status = 'cancelled' AND OLD.status IS DISTINCT FROM NEW.status THEN
		PERFORM pg_notify('runs_cancelled', NEW.id::text);
	END IF;
	RETURN NULL;
END
$$;
CREATE TRIGGER runs_notify_cancelled
	AFTER UPDATE ON runs
	FOR EACH ROW EXECUTE FUNCTION notify_run_cancelled();
