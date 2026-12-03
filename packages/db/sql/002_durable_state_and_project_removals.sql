-- Each run's Pi Durable state, in the `durable` schema; the queue of
-- project folders for a worker to remove; indexes and workspace-checked
-- links for older tables; the observability and analytics tables in
-- schemas of their own; and how long run detail, the audit log and
-- ended items are kept.

-- A run's durable state: Pi Durable's SQLite tables
-- (@earendil-works/pi-durable storage/sqlite/migrations.js), one set
-- shared by every run and keyed by it. Ids are Pi's, unique within one
-- run. `record` is Pi's record as JSON text: `json`, not `jsonb`,
-- because `jsonb` refuses the \u0000 and lone surrogate escapes a
-- model's output can hold. Text columns that Pi indexes (`kind`,
-- `key_value`, `request_id`) hold a JSON-encoded string, as Pi writes
-- them. Only the worker of the run's current claim writes it
-- (packages/db/src/durable/), and the state is deleted once the run
-- has finished.
CREATE SCHEMA durable;
GRANT USAGE ON SCHEMA durable TO werker_app;

-- Pi's `durable_metadata`: the next id and commit sequence of a run.
CREATE TABLE durable.runs (
	run_id uuid PRIMARY KEY,
	workspace_id uuid NOT NULL,
	next_id bigint NOT NULL DEFAULT 2,
	next_seq bigint NOT NULL DEFAULT 1,
	FOREIGN KEY (workspace_id, run_id) REFERENCES public.runs (workspace_id, id)
		ON DELETE CASCADE
);
CREATE INDEX durable_runs_workspace_run_idx ON durable.runs (workspace_id, run_id);

-- Which record type owns an id: Pi's one namespace across its types.
CREATE TABLE durable.record_ids (
	run_id uuid NOT NULL REFERENCES durable.runs (run_id) ON DELETE CASCADE,
	workspace_id uuid NOT NULL,
	id bigint NOT NULL,
	record_type text NOT NULL
		CHECK (record_type IN ('conversation', 'entry', 'task', 'submission', 'document')),
	PRIMARY KEY (run_id, id)
);

CREATE TABLE durable.conversations (
	run_id uuid NOT NULL REFERENCES durable.runs (run_id) ON DELETE CASCADE,
	workspace_id uuid NOT NULL,
	id bigint NOT NULL,
	owner_conversation_id bigint,
	owner_task_id bigint,
	record json NOT NULL,
	PRIMARY KEY (run_id, id)
);
CREATE INDEX conversations_by_owner_conversation
	ON durable.conversations (run_id, owner_conversation_id, id);
CREATE INDEX conversations_by_owner_task
	ON durable.conversations (run_id, owner_task_id, id);

CREATE TABLE durable.entries (
	run_id uuid NOT NULL REFERENCES durable.runs (run_id) ON DELETE CASCADE,
	workspace_id uuid NOT NULL,
	id bigint NOT NULL,
	conversation_id bigint NOT NULL,
	head bigint,
	commit_seq bigint NOT NULL,
	record json NOT NULL,
	PRIMARY KEY (run_id, id)
);
CREATE INDEX entries_by_conversation
	ON durable.entries (run_id, conversation_id, id DESC);
CREATE INDEX entry_heads_by_conversation
	ON durable.entries (run_id, conversation_id, id DESC) WHERE head IS NOT NULL;

CREATE TABLE durable.tasks (
	run_id uuid NOT NULL REFERENCES durable.runs (run_id) ON DELETE CASCADE,
	workspace_id uuid NOT NULL,
	id bigint NOT NULL,
	conversation_id bigint NOT NULL,
	kind text NOT NULL,
	status text NOT NULL
		CHECK (status IN ('pending', 'running', 'waiting', 'sleeping', 'completing', 'terminal')),
	abort_requested boolean NOT NULL,
	background boolean NOT NULL,
	record json NOT NULL,
	PRIMARY KEY (run_id, id)
);
CREATE INDEX tasks_by_status ON durable.tasks (run_id, status, id);
CREATE INDEX tasks_by_conversation ON durable.tasks (run_id, conversation_id, id);
CREATE INDEX tasks_by_kind ON durable.tasks (run_id, kind, id);
CREATE INDEX tasks_by_abort_requested ON durable.tasks (run_id, abort_requested, id);
CREATE INDEX tasks_by_background ON durable.tasks (run_id, background, id);

CREATE TABLE durable.submissions (
	run_id uuid NOT NULL REFERENCES durable.runs (run_id) ON DELETE CASCADE,
	workspace_id uuid NOT NULL,
	id bigint NOT NULL,
	conversation_id bigint NOT NULL,
	request_id text,
	status text NOT NULL CHECK (status IN ('queued', 'placed', 'done', 'unanswered')),
	record json NOT NULL,
	PRIMARY KEY (run_id, id)
);
CREATE INDEX submissions_by_request
	ON durable.submissions (run_id, conversation_id, request_id);
CREATE INDEX submissions_by_conversation
	ON durable.submissions (run_id, conversation_id, id);
CREATE INDEX submissions_by_status ON durable.submissions (run_id, status, id);

CREATE TABLE durable.documents (
	run_id uuid NOT NULL REFERENCES durable.runs (run_id) ON DELETE CASCADE,
	workspace_id uuid NOT NULL,
	id bigint NOT NULL,
	kind text NOT NULL,
	family smallint NOT NULL CHECK (family IN (0, 1)),
	key_value text NOT NULL,
	scope_kind text NOT NULL CHECK (scope_kind IN ('session', 'conversation', 'task')),
	owner_id bigint NOT NULL,
	created_at bigint NOT NULL,
	retired_at bigint,
	record json NOT NULL,
	PRIMARY KEY (run_id, id)
);
CREATE INDEX documents_by_address ON durable.documents
	(run_id, kind, scope_kind, owner_id, family, key_value, created_at DESC, retired_at);
CREATE INDEX documents_by_scope ON durable.documents (run_id, scope_kind, owner_id, id);
CREATE INDEX documents_by_scope_kind
	ON durable.documents (run_id, scope_kind, owner_id, kind, id);

-- A document's content: a base, then deltas on it.
CREATE TABLE durable.document_revisions (
	run_id uuid NOT NULL REFERENCES durable.runs (run_id) ON DELETE CASCADE,
	workspace_id uuid NOT NULL,
	document_id bigint NOT NULL,
	seq bigint NOT NULL,
	kind text NOT NULL CHECK (kind IN ('base', 'delta')),
	version bigint NOT NULL,
	content json NOT NULL,
	PRIMARY KEY (run_id, document_id, seq)
);
CREATE INDEX document_revisions_by_kind
	ON durable.document_revisions (run_id, document_id, kind, seq DESC);

DO $$
DECLARE
	t text;
BEGIN
	FOREACH t IN ARRAY ARRAY['runs', 'record_ids', 'conversations', 'entries',
		'tasks', 'submissions', 'documents', 'document_revisions']
	LOOP
		EXECUTE format('ALTER TABLE durable.%I ENABLE ROW LEVEL SECURITY', t);
		EXECUTE format($p$CREATE POLICY workspace_isolation ON durable.%I
			USING (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)
			WITH CHECK (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)$p$, t);
		EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON durable.%I TO werker_app', t);
	END LOOP;
END
$$;

-- Every run that has durable state, for workers to delete the state of
-- finished runs whose worker stopped before it could. Owned by the
-- table owner, so it sees every workspace; it returns only IDs.
CREATE FUNCTION durable_state_runs()
RETURNS TABLE (run_id uuid, run_workspace_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
	SELECT run_id, workspace_id FROM durable.runs
$$;
REVOKE ALL ON FUNCTION durable_state_runs() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION durable_state_runs() TO werker_app;

-- Project folders to remove. The web app cannot reach the folder of a
-- deleted project (`<projects dir>/<workspace>/<project>.git`), so it
-- queues the project here, in the transaction that deletes the
-- project row, and a worker removes the folder and then the row.
CREATE TABLE project_removals (
	project_id uuid PRIMARY KEY,
	workspace_id uuid NOT NULL REFERENCES auth.organization (id),
	created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE project_removals ENABLE ROW LEVEL SECURITY;
CREATE POLICY workspace_isolation ON project_removals
	USING (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)
	WITH CHECK (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid);
GRANT SELECT, INSERT, DELETE ON project_removals TO werker_app;

-- Wakes workers, with `workspace_id:project_id`.
CREATE FUNCTION notify_project_removal() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
	PERFORM pg_notify('project_removals',
		NEW.workspace_id::text || ':' || NEW.project_id::text);
	RETURN NULL;
END
$$;
CREATE TRIGGER project_removals_notify
	AFTER INSERT ON project_removals
	FOR EACH ROW EXECUTE FUNCTION notify_project_removal();

-- Every workspace's project folders waiting to be removed, oldest
-- first. Owned by the table owner, so it sees every workspace; it
-- returns only IDs.
CREATE FUNCTION pending_project_removals()
RETURNS TABLE (removal_project_id uuid, removal_workspace_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
	SELECT project_id, workspace_id FROM project_removals ORDER BY created_at
$$;
REVOKE ALL ON FUNCTION pending_project_removals() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION pending_project_removals() TO werker_app;

-- Lists of a workspace's runs, newest first (runs page, decisions,
-- overview); row-level security filters on workspace_id.
CREATE INDEX runs_workspace_queued_idx ON runs (workspace_id, queued_at DESC);

-- Links to a workspace's own rows are checked against the workspace:
-- a row cannot point at another workspace's agent, workflow, factory,
-- run or message. The single-column foreign keys they replace did not
-- check it.
ALTER TABLE workflows ADD CONSTRAINT workflows_workspace_id_id_key UNIQUE (workspace_id, id);
ALTER TABLE factory_messages ADD CONSTRAINT factory_messages_workspace_id_id_key UNIQUE (workspace_id, id);

ALTER TABLE workflow_steps
	DROP CONSTRAINT workflow_steps_workflow_id_fkey,
	DROP CONSTRAINT workflow_steps_agent_id_fkey,
	ADD FOREIGN KEY (workspace_id, workflow_id) REFERENCES workflows (workspace_id, id) ON DELETE CASCADE,
	ADD FOREIGN KEY (workspace_id, agent_id) REFERENCES agents (workspace_id, id) ON DELETE RESTRICT;
ALTER TABLE runs
	DROP CONSTRAINT runs_workflow_id_fkey,
	DROP CONSTRAINT runs_agent_id_fkey,
	ADD FOREIGN KEY (workspace_id, workflow_id) REFERENCES workflows (workspace_id, id)
		ON DELETE SET NULL (workflow_id),
	ADD FOREIGN KEY (workspace_id, agent_id) REFERENCES agents (workspace_id, id)
		ON DELETE SET NULL (agent_id);
ALTER TABLE agent_equipment
	DROP CONSTRAINT agent_equipment_agent_id_fkey,
	ADD FOREIGN KEY (workspace_id, agent_id) REFERENCES agents (workspace_id, id) ON DELETE CASCADE;
ALTER TABLE schedules
	DROP CONSTRAINT schedules_workflow_id_fkey,
	DROP CONSTRAINT schedules_agent_id_fkey,
	ADD FOREIGN KEY (workspace_id, workflow_id) REFERENCES workflows (workspace_id, id) ON DELETE CASCADE,
	ADD FOREIGN KEY (workspace_id, agent_id) REFERENCES agents (workspace_id, id) ON DELETE CASCADE;
ALTER TABLE projects
	DROP CONSTRAINT projects_workflow_id_fkey,
	DROP CONSTRAINT projects_agent_id_fkey,
	DROP CONSTRAINT projects_factory_id_fkey,
	DROP CONSTRAINT projects_run_id_fkey,
	ADD FOREIGN KEY (workspace_id, workflow_id) REFERENCES workflows (workspace_id, id)
		ON DELETE SET NULL (workflow_id),
	ADD FOREIGN KEY (workspace_id, agent_id) REFERENCES agents (workspace_id, id)
		ON DELETE SET NULL (agent_id),
	ADD FOREIGN KEY (workspace_id, factory_id) REFERENCES factories (workspace_id, id)
		ON DELETE SET NULL (factory_id),
	ADD FOREIGN KEY (workspace_id, run_id) REFERENCES runs (workspace_id, id)
		ON DELETE SET NULL (run_id);
ALTER TABLE item_runs
	DROP CONSTRAINT item_runs_workflow_id_fkey,
	ADD FOREIGN KEY (workspace_id, workflow_id) REFERENCES workflows (workspace_id, id) ON DELETE CASCADE;
ALTER TABLE factory_turns
	DROP CONSTRAINT factory_turns_message_id_fkey,
	ADD FOREIGN KEY (workspace_id, message_id) REFERENCES factory_messages (workspace_id, id) DEFERRABLE;
ALTER TABLE factory_asks
	DROP CONSTRAINT factory_asks_message_id_fkey,
	ADD FOREIGN KEY (workspace_id, message_id) REFERENCES factory_messages (workspace_id, id) DEFERRABLE;

-- Run measurements (traces, spend, totals, scores) and the public
-- site's page views, each in a schema of its own. Moving a table keeps
-- its rows, indexes, keys, grants and row-level security.
CREATE SCHEMA observability;
GRANT USAGE ON SCHEMA observability TO werker_app;
ALTER TABLE run_spans SET SCHEMA observability;
ALTER TABLE run_usage SET SCHEMA observability;
ALTER TABLE run_totals SET SCHEMA observability;
ALTER TABLE run_agent_totals SET SCHEMA observability;
ALTER TABLE run_scores SET SCHEMA observability;
ALTER TABLE score_definitions SET SCHEMA observability;

CREATE SCHEMA analytics;
GRANT USAGE ON SCHEMA analytics TO werker_app;
ALTER TABLE page_views SET SCHEMA analytics;
ALTER TABLE page_view_salt SET SCHEMA analytics;

-- Functions that name the moved tables find them on their search path.
ALTER FUNCTION page_view_salt() SET search_path = public, analytics;
ALTER FUNCTION record_page_view(jsonb) SET search_path = public, analytics;
ALTER FUNCTION page_view_overview(text) SET search_path = public, analytics;
ALTER FUNCTION delete_old_page_views(integer) SET search_path = public, analytics;
ALTER FUNCTION claim_next_run_score(interval) SET search_path = public, observability;

-- Whether a run's totals are written and final, so it is not read for
-- totals again. Set by the totals row (`run_totals_final`); a finished
-- run's status does not change.
ALTER TABLE runs ADD COLUMN totals_final boolean NOT NULL DEFAULT false;
UPDATE runs r SET totals_final = true
FROM observability.run_totals t
WHERE t.run_id = r.id AND t.final AND t.status = r.status;
CREATE INDEX runs_totals_pending_idx ON runs (queued_at) WHERE NOT totals_final;

CREATE FUNCTION run_totals_final() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
	IF NEW.final THEN
		UPDATE runs SET totals_final = true
		WHERE id = NEW.run_id AND status = NEW.status AND NOT totals_final;
	END IF;
	RETURN NULL;
END
$$;
CREATE TRIGGER run_totals_final
	AFTER INSERT OR UPDATE OF final, status ON observability.run_totals
	FOR EACH ROW EXECUTE FUNCTION run_totals_final();

-- Runs whose totals a worker has still to write: none yet, a status
-- that has changed since, or an ended run whose row is not final (its
-- sandbox was still running when it was written). Oldest first. Owned
-- by the table owner, so it sees every workspace; it returns only IDs.
CREATE OR REPLACE FUNCTION runs_needing_totals(most integer)
RETURNS TABLE (run_id uuid, run_workspace_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, observability AS $$
	SELECT r.id, r.workspace_id
	FROM runs r
	LEFT JOIN run_totals t ON t.run_id = r.id
	WHERE NOT r.totals_final
	  AND (t.run_id IS NULL
	       OR t.status <> r.status
	       OR (NOT t.final AND r.status IN ('done', 'failed', 'cancelled')))
	ORDER BY r.queued_at
	LIMIT most
$$;

-- How long the instance keeps what grows with use, in days; null keeps
-- it for ever. Run detail (traces and activity) counts from when the
-- run ended; ended project previews from when they ended; discarded
-- changes by asking from when they were discarded. Spend, totals, step
-- results, factory conversations and versions are always kept. The
-- defaults are `retention_defaults` in packages/domain.
ALTER TABLE instance_settings
	ADD COLUMN keep_run_detail_days integer DEFAULT 90 CHECK (keep_run_detail_days > 0),
	ADD COLUMN keep_audit_days integer DEFAULT 365 CHECK (keep_audit_days > 0),
	ADD COLUMN keep_ended_items_days integer DEFAULT 30 CHECK (keep_ended_items_days > 0);

-- Changes the retention settings. Keys absent from `change` keep their
-- value; null keeps for ever. The web app checks the user is an
-- instance admin first.
CREATE FUNCTION update_retention_settings(change jsonb)
RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
	UPDATE instance_settings SET
		keep_run_detail_days = CASE WHEN change ? 'keep_run_detail_days'
			THEN (change->>'keep_run_detail_days')::integer ELSE keep_run_detail_days END,
		keep_audit_days = CASE WHEN change ? 'keep_audit_days'
			THEN (change->>'keep_audit_days')::integer ELSE keep_audit_days END,
		keep_ended_items_days = CASE WHEN change ? 'keep_ended_items_days'
			THEN (change->>'keep_ended_items_days')::integer ELSE keep_ended_items_days END;
$$;
REVOKE ALL ON FUNCTION update_retention_settings(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION update_retention_settings(jsonb) TO werker_app;

-- Deletes what is older than the retention settings; returns how many
-- rows of each table went. A worker calls it once a day.
CREATE FUNCTION delete_expired_records()
RETURNS TABLE (table_name text, deleted integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, observability AS $$
DECLARE
	s instance_settings;
BEGIN
	SELECT * INTO s FROM instance_settings;

	IF s.keep_run_detail_days IS NOT NULL THEN
		RETURN QUERY WITH gone AS (
			DELETE FROM run_events e USING runs r
			WHERE e.run_id = r.id
			  AND r.finished_at < now() - make_interval(days => s.keep_run_detail_days)
			RETURNING 1
		) SELECT 'run_events', count(*)::int FROM gone;
		RETURN QUERY WITH gone AS (
			DELETE FROM run_spans p USING runs r
			WHERE p.run_id = r.id
			  AND r.finished_at < now() - make_interval(days => s.keep_run_detail_days)
			RETURNING 1
		) SELECT 'run_spans', count(*)::int FROM gone;
	END IF;

	IF s.keep_audit_days IS NOT NULL THEN
		-- Their entities go with them.
		RETURN QUERY WITH gone AS (
			DELETE FROM audit_events
			WHERE at < now() - make_interval(days => s.keep_audit_days)
			RETURNING 1
		) SELECT 'audit_events', count(*)::int FROM gone;
	END IF;

	IF s.keep_ended_items_days IS NOT NULL THEN
		RETURN QUERY WITH gone AS (
			DELETE FROM project_previews
			WHERE ended_at < now() - make_interval(days => s.keep_ended_items_days)
			RETURNING 1
		) SELECT 'project_previews', count(*)::int FROM gone;
		RETURN QUERY WITH gone AS (
			DELETE FROM starter_changes
			WHERE discarded_at < now() - make_interval(days => s.keep_ended_items_days)
			RETURNING 1
		) SELECT 'starter_changes', count(*)::int FROM gone;
	END IF;
END
$$;
REVOKE ALL ON FUNCTION delete_expired_records() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION delete_expired_records() TO werker_app;
