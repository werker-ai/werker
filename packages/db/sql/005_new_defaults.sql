-- Personal defaults belong to this membership, not to the workspace.
ALTER TABLE auth.member
	ADD COLUMN new_run_model text,
	ADD COLUMN new_planning_model text,
	ADD COLUMN hide_dictation boolean NOT NULL DEFAULT false;

-- Null keeps the existing workspace planning behaviour.
ALTER TABLE runs ADD COLUMN planning_model_id text;
