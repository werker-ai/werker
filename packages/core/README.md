# @werkerai/core

Use cases the apps call, composed from db, rules and domain.

- `queue_run`: queue one agent run, a workflow (steps), or a workflow
  generated from a description (`describe`).
- `list_runs`, `get_run`, `read_run_events`, `watch_run`,
  `is_finished`: reading runs and following them live.
- `add_connection`, `read_master_key`: store a tenant connection with
  its key encrypted before it leaves the process.
- `connect_database`, `resolve_dev_tenant`: connection setup and the
  development stand-in for sign-in.
- `prepare_workflow_request`: trims and validates instructions.
