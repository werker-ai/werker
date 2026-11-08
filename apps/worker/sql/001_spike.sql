-- Spike schema: tenants, connections and a run queue with row-level
-- security. Run as the database owner.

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

CREATE TABLE connections (
	id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	tenant_id uuid NOT NULL REFERENCES tenants (id),
	adapter text NOT NULL,
	base_url text,
	-- A reference to a stored secret, never the secret itself.
	secret_ref text,
	created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE runs (
	id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	tenant_id uuid NOT NULL REFERENCES tenants (id),
	connection_id uuid NOT NULL REFERENCES connections (id),
	model_id text NOT NULL,
	instructions text NOT NULL,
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
ALTER TABLE connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE runs ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON tenants
	USING (id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY tenant_isolation ON connections
	USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
	WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY tenant_isolation ON runs
	USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
	WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

GRANT SELECT ON tenants TO werker_app;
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
