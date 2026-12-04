-- Files a person sends with a request, on /new or from the CLI. The web
-- app mounts the projects folder read-only, so their bytes wait here:
-- a worker writes them into /work/attachments before the run's sandbox
-- runs its first command, and they are saved with the run's project.
-- `content` is cleared when the run finishes or is cancelled; the row
-- stays, so the run still lists what was sent.
CREATE TABLE run_attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id uuid NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
  workspace_id uuid NOT NULL REFERENCES auth.organization(id),
  position integer NOT NULL CHECK (position >= 0),
  -- A file name, no folders (`attachment_name` in @werkerai/rules).
  name text NOT NULL CHECK (btrim(name) <> '' AND name !~ '[/\\]'),
  media_type text NOT NULL,
  size bigint NOT NULL CHECK (size > 0),
  content bytea,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (run_id, position),
  UNIQUE (run_id, name)
);
ALTER TABLE run_attachments ENABLE ROW LEVEL SECURITY;
CREATE POLICY workspace_isolation ON run_attachments
  USING (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)
  WITH CHECK (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid);
GRANT SELECT, INSERT, UPDATE ON run_attachments TO werker_app;

-- How many files one request may carry and the largest, in MB. The
-- defaults and highest values are `attachment_count_limit` and
-- `attachment_file_mb_limit` in @werkerai/domain.
ALTER TABLE instance_settings
  ADD COLUMN attachment_count integer NOT NULL DEFAULT 5
    CHECK (attachment_count BETWEEN 1 AND 10),
  ADD COLUMN attachment_file_mb integer NOT NULL DEFAULT 10
    CHECK (attachment_file_mb BETWEEN 1 AND 25);

-- As in 001, with the two attachment settings.
CREATE OR REPLACE FUNCTION update_instance_settings(change jsonb)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
	chosen text;
BEGIN
	SELECT COALESCE(change->>'sandbox_adapter', sandbox_adapter)
	INTO chosen FROM instance_settings;

	-- Each provider keeps its own key; null removes the chosen one's.
	IF change ? 'sandbox_key' THEN
		IF change->>'sandbox_key' IS NULL THEN
			DELETE FROM sandbox_provider_keys WHERE adapter = chosen;
		ELSE
			INSERT INTO sandbox_provider_keys (adapter, sandbox_key)
			VALUES (chosen, change->>'sandbox_key')
			ON CONFLICT (adapter)
			DO UPDATE SET sandbox_key = EXCLUDED.sandbox_key;
		END IF;
	END IF;

	-- The default image is always one of the listed images.
	IF change ? 'sandbox_image' THEN
		INSERT INTO sandbox_images (image)
		VALUES (btrim(change->>'sandbox_image'))
		ON CONFLICT (image) DO NOTHING;
	END IF;

	-- A probe that failed for want of a key says nothing about the
	-- image: with a new key every image is probed again.
	IF change ? 'sandbox_key' THEN
		UPDATE sandbox_images SET probe_requested_at = now();
	END IF;

	UPDATE instance_settings SET
		worker_concurrency = CASE WHEN change ? 'worker_concurrency'
			THEN (change->>'worker_concurrency')::integer ELSE worker_concurrency END,
		default_workspace_run_limit = CASE WHEN change ? 'default_workspace_run_limit'
			THEN (change->>'default_workspace_run_limit')::integer ELSE default_workspace_run_limit END,
		sandbox_image = CASE WHEN change ? 'sandbox_image'
			THEN btrim(change->>'sandbox_image') ELSE sandbox_image END,
		sandbox_memory_mb = CASE WHEN change ? 'sandbox_memory_mb'
			THEN (change->>'sandbox_memory_mb')::integer ELSE sandbox_memory_mb END,
		sandbox_cpus = CASE WHEN change ? 'sandbox_cpus'
			THEN (change->>'sandbox_cpus')::real ELSE sandbox_cpus END,
		sandbox_pids_limit = CASE WHEN change ? 'sandbox_pids_limit'
			THEN (change->>'sandbox_pids_limit')::integer ELSE sandbox_pids_limit END,
		sandbox_network = CASE WHEN change ? 'sandbox_network'
			THEN change->>'sandbox_network' ELSE sandbox_network END,
		sandbox_allowed_hosts = CASE WHEN change ? 'sandbox_allowed_hosts'
			THEN ARRAY(SELECT jsonb_array_elements_text(change->'sandbox_allowed_hosts'))
			ELSE sandbox_allowed_hosts END,
		sandbox_adapter = CASE WHEN change ? 'sandbox_adapter'
			THEN change->>'sandbox_adapter' ELSE sandbox_adapter END,
		-- A key belongs to one provider and is never sent to another:
		-- the key in use is always the one saved for the provider
		-- chosen, or none.
		sandbox_key = (
			SELECT k.sandbox_key FROM sandbox_provider_keys k
			WHERE k.adapter = chosen
		),
		sandbox_host = CASE WHEN change ? 'sandbox_host'
			THEN change->>'sandbox_host' ELSE sandbox_host END,
		sandbox_max_running = CASE WHEN change ? 'sandbox_max_running'
			THEN (change->>'sandbox_max_running')::integer ELSE sandbox_max_running END,
		sandbox_stop_waiting = CASE WHEN change ? 'sandbox_stop_waiting'
			THEN (change->>'sandbox_stop_waiting')::boolean ELSE sandbox_stop_waiting END,
		attachment_count = CASE WHEN change ? 'attachment_count'
			THEN (change->>'attachment_count')::integer ELSE attachment_count END,
		attachment_file_mb = CASE WHEN change ? 'attachment_file_mb'
			THEN (change->>'attachment_file_mb')::integer ELSE attachment_file_mb END,
		sandbox_host_checked = CASE
			WHEN change ? 'sandbox_key'
				OR (change ? 'sandbox_adapter'
					AND change->>'sandbox_adapter' <> sandbox_adapter)
			THEN NULL ELSE sandbox_host_checked END;
END
$$;
