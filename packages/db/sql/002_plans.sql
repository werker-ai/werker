-- What a generated plan asked of the platform beyond agents and
-- steps (see docs/creation-schema.md), added after 001 so an existing
-- database gains it with `pnpm db:migrate` and keeps its data.

-- The viewer's time zone when the work was described, so recurring
-- work gets a schedule in their own time. Null when not known.
ALTER TABLE runs ADD COLUMN time_zone text;

-- The plan of a generated run: its schedule, each need and whether
-- it was ready, and what could not be done. Null when not generated.
ALTER TABLE runs ADD COLUMN plan jsonb;

-- The same plan on the workflow or agent the run created, for its
-- own page and its later runs. Null when made by hand, and on an
-- agent a plan reused.
ALTER TABLE workflows ADD COLUMN plan jsonb;
ALTER TABLE agents ADD COLUMN plan jsonb;
