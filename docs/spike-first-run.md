---
title: Spike - first runs
aliases: [spike, worker spike]
---

# Spike: first runs

Throwaway spike: one agent run end to end. Postgres queue with
row-level security, a worker that claims runs, Pi Durable per-run
storage, Code Mode, and model keys supplied by connection rows.

## Run it

```sh
pnpm db:up        # Postgres on 127.0.0.1:54329
pnpm db:migrate
# Creates the user, and the tenant if new (the user becomes its owner).
WERKER_USER_PASSWORD=... pnpm add-user --email you@example.com --tenant tenant-a
WERKER_USER_PASSWORD=... pnpm add-user --email b@example.com --tenant tenant-b
pnpm connect --tenant tenant-a --adapter openai --key-env OPENAI_API_KEY
pnpm connect --tenant tenant-b --adapter fireworks --key-env FIREWORKS_API_KEY
pnpm connect --tenant tenant-a --adapter typesafe --key-env TYPESAFE_API_KEY --bind classify@1 --model jev-latest
pnpm enqueue "Use the codemode tool to sum 1 to 100."
pnpm worker   # needs only WERKER_SECRET_KEY, loaded with nopeek
pnpm db:rls-check
```

Run storage is written to `data/runs/<run id>.sqlite` (ignored by
Git).

## Results (2026-11-08)

- A Code Mode run completed with the right answer and a streamed
  transcript.
- `kill -9` after the first tool result, then a restart once the
  30-second lease expired: the run was claimed again (attempt 2), the
  finished step came back from storage without a new model call, and
  the remaining steps ran.
- RLS: no tenant set returns no rows; one tenant cannot read another's
  connection; inserting a row for another tenant is refused.
- A model ID the connection's adapter does not list is refused when
  the run is queued, so no run is created (checked against the
  adapter's built-in model catalogue; no key or network call).

### Workflows

`packages/runtime/src/workflow.ts` runs a workflow as one durable task
(`werker.workflow`). Each step is an agent in a child conversation the
task owns; earlier steps' outputs are added to the next step's prompt.
The checkpoint holds the step index, the outputs so far and the
current step's conversation ID.

```sh
pnpm enqueue \
  --step "facts: List three facts about X." \
  --step "draft: Explain X using only the facts." \
  --step "check: Check the draft against the facts; reply PASS or FAIL."
```

- A three-step workflow (facts, draft, check) completed; each step
  used the previous steps' outputs.
- `kill -9` after step 2 started: after the restart the run was
  claimed again (attempt 2), step 1 did not run again, step 2 resumed
  in its existing conversation (same request ID), and step 3 ran.
- A failed step ends the workflow `failed` with the outputs so far
  (tested before queue-time model checks, with a model its provider
  lacked: `failed: Step "one" failed: no_model`).

## Shortcuts taken

- Runs execute Code Mode in the worker process, not in a sandbox. The
  design is one sandbox per run ([sandboxes](sandboxes.md)); the only
  tool so far, `define_workflow`, only validates and saves steps.
- One run at a time per worker; the lease is 30 seconds, renewed
  every 10.
- Pi Durable 1.5.0 removed `viewState()`, which 1.4.0 documented;
  `watch()` replaces it.

### Live run view

The worker writes progress to `run_events` (in
`packages/db/sql/001_schema.sql`); a trigger sends
`pg_notify('run_events', run_id)` on each event and on status changes.
The web app (`apps/web/src/routes/runs`) lists a tenant's runs and
streams one run over server-sent events (`/runs/<id>/events`): a
notification only wakes the stream, which then reads new rows under
the tenant's row-level security. The worker flushes its event writes
before setting a run's final status, so the stream, which closes on
`done` or `failed`, does not miss the last events.

- Tested against the production build: every step event, each step's
  output and the final status arrived in order; another tenant gets
  404 for the run.
- Run pages and the event stream need a signed-in user whose role in
  the tenant holds `view:run`
  ([sign-in](tenancy-and-access.md#whats-built)). The web app connects
  only as the restricted `werker_app` role.
- The web app closes its Postgres pool and `LISTEN` connection on
  adapter-node's `sveltekit:shutdown` event; without that, the open
  connections kept the server running after SIGTERM.

### Generated workflows

`pnpm enqueue --describe "<description>"` queues a run with `generate`
set. The workflow task starts in a `generate` phase: a child
conversation whose only tool is `define_workflow`, with a brief
describing what step agents can do. The tool checks the steps with
`workflow_step_problems` (in `@werkerai/rules`: at least one step,
each named with instructions, unique names); problems go back to the
model as an error so it can retry. Valid steps are saved on the run
row and the task continues with them as an ordinary workflow. Other
conversations do not get the `define_workflow` tool.

- "Plan a three-day beginner running schedule, then check it is safe…,
  then write it up…" generated three steps (plan, safety check,
  friendly message) in about 5 seconds; the safety step's concerns
  were carried into the final message.
- `kill -9` during generation: after the restart the run was claimed
  again (attempt 2), generation resumed in the same conversation, and
  the generated workflow ran.

### Stored secrets

Each connection's key is stored encrypted in the `secrets` table
(row-level security like every tenant table). `pnpm connect` reads the
key from an environment variable through nopeek, seals it with
AES-256-GCM under `WERKER_SECRET_KEY` (bound to the tenant and secret
ID) and stores only the sealed value. The worker is started with only
`WERKER_SECRET_KEY`; it opens a run's key when the run starts and
passes it to pi-ai, whose own environment lookup is off. Provider keys
are no longer in the worker's environment.
