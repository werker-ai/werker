# @werkerai/runtime

The run engine. The only package that uses Pi Durable and the other
`@earendil-works/*` packages apart from pi-ai.

- `start_worker(db, options)`: claims runs from the Postgres queue,
  runs each in its own Pi Durable storage with Code Mode, records run
  events and the outcome. `worker.ts` is the claim loop and timers;
  `run/` executes one claimed run (`run/execute.ts`); `sandbox/` is
  the run's sandbox, the image it starts from, the probe of each
  listed image and the sandbox host's upkeep.
- `workflow.ts`: a workflow as one durable task; each step runs in a
  child conversation configured with its agent's instructions. An
  optional first phase generates the agents and steps from a
  description with a `define_workflow` tool; the worker saves them as
  agents and a workflow. Steps end with `finish_step`: done, failed,
  or stopped for the user's input
  ([step results](../../apps/site/src/content/docs/engineering/agents-workflows-factories.md#step-results)).
- `project/files.ts`: reads the files a step keeps out of its sandbox.
- `loops/totals.ts`: writes what each run came to (`run_totals`) when
  it pauses or ends, and sweeps once a minute for runs it missed
  ([metrics per piece of work](../../apps/site/src/content/docs/engineering/observability.md#metrics-per-piece-of-work)).

Durable resume and what was tested:
[database and events](../../apps/site/src/content/docs/engineering/database-and-events.md#durable-runs).
