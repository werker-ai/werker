-- Workflows a factory can use, and when one is required.
--
-- An attachment belongs to one factory and points at one of the
-- workspace's saved workflows. Whether the workflow is merely
-- available, or required for a named kind of work, is a property of
-- the attachment, not the workflow: another factory can attach the
-- same workflow on different terms. A required attachment carries the
-- kind of work it applies to and, in the person's words, when it
-- applies.
--
-- This records and displays the requirement. Starting workflows from
-- rooms, tracking completion for a particular item, and enforcing a
-- delivery gate are follow-up work (issue #141).
CREATE TABLE factory_workflows (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES auth.organization(id),
  factory_id uuid NOT NULL,
  -- A saved workflow of the same workspace. Deleting a workflow a
  -- factory still attaches is refused (RESTRICT), as with an agent a
  -- step or member uses.
  workflow_id uuid NOT NULL,
  -- 'available': the team may use it. 'required': it is expected for
  -- the kind of work named below.
  requirement text NOT NULL CHECK (requirement IN ('available', 'required')),
  -- The named kind of work a required workflow is for. Empty for an
  -- available one.
  kind_of_work text NOT NULL DEFAULT '',
  -- When it applies, in the person's words. Empty for none.
  applies_when text NOT NULL DEFAULT '',
  -- A required attachment names the kind of work it is for.
  CHECK (requirement <> 'required' OR btrim(kind_of_work) <> ''),
  -- An available attachment is for no particular kind of work.
  CHECK (requirement <> 'available' OR btrim(kind_of_work) = ''),
  created_at timestamptz NOT NULL DEFAULT now(),
  -- One attachment per workflow per factory.
  UNIQUE (workspace_id, factory_id, workflow_id),
  FOREIGN KEY (workspace_id, factory_id) REFERENCES factories(workspace_id, id) ON DELETE CASCADE,
  -- A workflow of the same workspace, not merely one with the same id.
  FOREIGN KEY (workspace_id, workflow_id) REFERENCES workflows(workspace_id, id) ON DELETE RESTRICT
);

-- A workflow cannot be attached to a factory in another workspace.
CREATE UNIQUE INDEX factory_workflows_scope ON factory_workflows (workspace_id, factory_id, id);
-- Deleting a workflow finds the attachments that stop it.
CREATE INDEX factory_workflows_workflow_idx ON factory_workflows (workflow_id);
-- Reading a factory's attachments.
CREATE INDEX factory_workflows_factory_idx ON factory_workflows (factory_id, created_at, id);

ALTER TABLE factory_workflows ENABLE ROW LEVEL SECURITY;
CREATE POLICY workspace_isolation ON factory_workflows
  USING (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)
  WITH CHECK (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid);

GRANT SELECT, INSERT, UPDATE, DELETE ON factory_workflows TO werker_app;
