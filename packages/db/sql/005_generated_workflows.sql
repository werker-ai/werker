-- A run can ask for its workflow to be generated from its instructions.
ALTER TABLE runs ADD COLUMN generate boolean NOT NULL DEFAULT false;
