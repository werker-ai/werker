# @werkerai/core

Use cases the apps call, composed from db, rules and domain.

- `queue_run`: queue one agent run or a workflow (validated).
- `list_runs`, `get_run`, `read_run_events`, `watch_run`,
  `is_finished`: reading runs and following them live.
- `connect_database`, `resolve_dev_tenant`: connection setup and the
  development stand-in for sign-in.
- `prepare_workflow_request`: trims and validates instructions.
