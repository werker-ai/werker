# @werkerai/runtime

The run engine. The only package that uses Pi Durable and the other
`@earendil-works/*` packages apart from pi-ai.

- `start_worker(db, options)`: claims runs from the Postgres queue,
  runs each in its own Pi Durable storage with Code Mode, records run
  events and the outcome.
- `workflow.ts`: a workflow as one durable task whose steps are agents
  in child conversations; an optional first phase generates the steps
  from a description with a `define_workflow` tool.

See [the spike notes](../../docs/spike-first-run.md) for what has been
tested.
