# @werkerai/core

Use cases the apps call, composed from db, rules and domain.

- `queue_run`: queue one agent run, a workflow (steps), a saved
  workflow (`workflow_id`), or a workflow generated from a description
  (`describe`).
- `list_workflows`, `get_workflow`, `list_agents`, `get_agent`,
  `update_agent`: saved workflows and agents.
- `list_runs`, `get_run`, `read_run_events`, `watch_run`,
  `is_finished`: reading runs and following them live.
- `add_connection`, `read_master_key`: store a tenant connection with
  its key encrypted before it leaves the process.
- `connect_database`, `resolve_tenant`: connection setup, and a tenant
  ID from its slug for operator scripts.
- `connect_auth`, `handle_auth_request`, `sign_in_email`, `sign_out`,
  `current_user`, `choose_membership`, `has_permission`,
  `add_user_to_tenant`: sign-in and permission checks through
  `@werkerai/auth`
  ([tenancy and access](../../apps/site/src/content/docs/engineering/tenancy-and-access.md)).
- `prepare_workflow_request`: trims and validates instructions.
