-- Progress events a run publishes for live views. A notification only
-- says which run changed; readers query the rows.
CREATE TABLE run_events (
	id bigserial PRIMARY KEY,
	run_id uuid NOT NULL REFERENCES runs (id),
	tenant_id uuid NOT NULL REFERENCES tenants (id),
	at timestamptz NOT NULL DEFAULT now(),
	kind text NOT NULL,
	text text NOT NULL
);

CREATE INDEX run_events_run_idx ON run_events (run_id, id);

ALTER TABLE run_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON run_events
	USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
	WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

GRANT SELECT, INSERT ON run_events TO werker_app;
GRANT USAGE ON SEQUENCE run_events_id_seq TO werker_app;

CREATE FUNCTION notify_run_event() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
	PERFORM pg_notify('run_events', NEW.run_id::text);
	RETURN NULL;
END
$$;

CREATE TRIGGER run_events_notify
	AFTER INSERT ON run_events
	FOR EACH ROW EXECUTE FUNCTION notify_run_event();

-- Status changes are events too, so a live view sees them.
CREATE FUNCTION notify_run_status() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
	IF NEW.status IS DISTINCT FROM OLD.status THEN
		PERFORM pg_notify('run_events', NEW.id::text);
	END IF;
	RETURN NULL;
END
$$;

CREATE TRIGGER runs_notify_status
	AFTER UPDATE ON runs
	FOR EACH ROW EXECUTE FUNCTION notify_run_status();
