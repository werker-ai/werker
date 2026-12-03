-- A saved definition can be retired without changing its run history.
ALTER TABLE agents ADD COLUMN archived_at timestamptz;
ALTER TABLE workflows ADD COLUMN archived_at timestamptz;
ALTER TABLE factories ADD COLUMN archived_at timestamptz;

-- Serialize every launch path (including scheduled runs and batch children)
-- with retirement of the selected definition.
CREATE FUNCTION guard_archived_run_target() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.agent_id IS NOT NULL THEN
    PERFORM 1 FROM agents WHERE id = NEW.agent_id AND archived_at IS NULL FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Agent is not available'; END IF;
  END IF;
  IF NEW.workflow_id IS NOT NULL THEN
    PERFORM 1 FROM workflows WHERE id = NEW.workflow_id AND archived_at IS NULL FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Workflow is not available'; END IF;
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER runs_guard_archived_target BEFORE INSERT ON runs
FOR EACH ROW WHEN (NEW.agent_id IS NOT NULL OR NEW.workflow_id IS NOT NULL)
EXECUTE FUNCTION guard_archived_run_target();
