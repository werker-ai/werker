-- A run is either one agent (instructions) or a workflow (steps).
ALTER TABLE runs ADD COLUMN workflow jsonb;
