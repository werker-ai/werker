-- Werker schema, squashed while the design is changing quickly.
-- Run as the database owner by `pnpm db:migrate`.

DO $$
BEGIN
	IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'werker_app') THEN
		CREATE ROLE werker_app LOGIN PASSWORD 'werker_app';
	END IF;
END
$$;

CREATE TABLE tenants (
	id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	name text NOT NULL,
	parent_tenant_id uuid REFERENCES tenants (id),
	created_at timestamptz NOT NULL DEFAULT now()
);

-- Encrypted credentials. `sealed` is AES-256-GCM ciphertext under the
-- install's master key, bound to its tenant and ID; the database never
-- sees a plaintext secret.
CREATE TABLE secrets (
	id uuid PRIMARY KEY,
	tenant_id uuid NOT NULL REFERENCES tenants (id),
	sealed text NOT NULL,
	created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE connections (
	id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	tenant_id uuid NOT NULL REFERENCES tenants (id),
	adapter text NOT NULL,
	base_url text,
	secret_id uuid REFERENCES secrets (id),
	created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE runs (
	id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	tenant_id uuid NOT NULL REFERENCES tenants (id),
	connection_id uuid NOT NULL REFERENCES connections (id),
	model_id text NOT NULL,
	instructions text NOT NULL,
	-- A workflow's steps; null for a single agent run until generated.
	workflow jsonb,
	-- Generate the workflow from the instructions before running.
	generate boolean NOT NULL DEFAULT false,
	status text NOT NULL DEFAULT 'queued'
		CHECK (status IN ('queued', 'running', 'done', 'failed')),
	result text,
	error text,
	attempts integer NOT NULL DEFAULT 0,
	lease_until timestamptz,
	queued_at timestamptz NOT NULL DEFAULT now(),
	started_at timestamptz,
	finished_at timestamptz
);

CREATE INDEX runs_claimable_idx ON runs (queued_at)
	WHERE status IN ('queued', 'running');

-- Row-level security: the app sets app.tenant_id per transaction.
ALTER TABLE tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE secrets ENABLE ROW LEVEL SECURITY;
ALTER TABLE connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE runs ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON tenants
	USING (id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY tenant_isolation ON secrets
	USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
	WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY tenant_isolation ON connections
	USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
	WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY tenant_isolation ON runs
	USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
	WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

GRANT SELECT ON tenants TO werker_app;
GRANT SELECT, INSERT ON secrets TO werker_app;
GRANT SELECT, INSERT, UPDATE ON connections, runs TO werker_app;

-- Wake workers when a run is queued.
CREATE FUNCTION notify_run_queued() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
	PERFORM pg_notify('runs_queued', '');
	RETURN NULL;
END
$$;

CREATE TRIGGER runs_notify_queued
	AFTER INSERT ON runs
	FOR EACH STATEMENT EXECUTE FUNCTION notify_run_queued();

-- The one cross-tenant read: claim the next queued run, or a running
-- run whose lease has expired (its worker died). Owned by the table
-- owner, so it sees every tenant; it returns only the claimed run.
CREATE FUNCTION claim_next_run(lease interval)
RETURNS TABLE (run_id uuid, run_tenant_id uuid, run_attempts integer)
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
	UPDATE runs r
	SET status = 'running',
	    started_at = coalesce(r.started_at, now()),
	    attempts = r.attempts + 1,
	    lease_until = now() + lease
	WHERE r.id = (
		SELECT id FROM runs
		WHERE status = 'queued'
		   OR (status = 'running' AND lease_until < now())
		ORDER BY queued_at
		FOR UPDATE SKIP LOCKED
		LIMIT 1
	)
	RETURNING r.id, r.tenant_id, r.attempts;
$$;

REVOKE ALL ON FUNCTION claim_next_run(interval) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION claim_next_run(interval) TO werker_app;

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

-- Spike stand-in for sign-in: resolve a tenant by name so the web app
-- can scope itself without the owner role. Remove once auth exists.
CREATE FUNCTION dev_tenant_id(tenant_name text) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
	SELECT id FROM tenants WHERE name = tenant_name;
$$;

REVOKE ALL ON FUNCTION dev_tenant_id(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION dev_tenant_id(text) TO werker_app;
