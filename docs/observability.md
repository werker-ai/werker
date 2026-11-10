---
title: Run traces, audit log and telemetry
aliases: [observability, audit log, telemetry, traces]
---

# Run traces, audit log and telemetry

Mostly planned design. Built: what each run spent ([usage](#usage)).
Each record answers a different question.

| Record    | Question it answers                           | Store                   |
| --------- | --------------------------------------------- | ----------------------- |
| Run trace | What did this run actually do?                | Per-run durable storage |
| Audit log | Who or what changed something, and when?      | Postgres, append-only   |
| Telemetry | Is the system healthy, and what changed when? | OpenTelemetry           |

## Run traces

A run can report success while its setup is broken: an agent works
around stale instructions or failing tools and still finishes. Finding
that needs the run's history, not only its result.

- Record every model turn and tool call: arguments, results, errors,
  retries, timings and usage.
- [Pi Durable](https://github.com/earendil-works/pi/tree/main/packages/durable)
  already stores a conversation's entries (user input, model
  responses, tool results) and its usage, so most of the trace exists
  in each run's storage.
- Keep traces long enough to evaluate them (retention not set).
- Derive signals the [improvement loop](agents-workflows-factories.md)
  can use, such as failed tool calls, the same call repeated and
  success reached after errors.

## Usage

Built. When a run finishes, stops or waits for input, the worker
writes what it has spent per model to `run_usage`: input, output and
cached tokens, and cost at the provider catalog's prices (an estimate;
0 when the catalog has no price). The figures are the run's total from
Pi Durable's `pi.usage` (`usage_rows` in
`packages/runtime/src/usage.ts`), so writing them again replaces the
row instead of adding to it.

- A run's page shows its tokens and cost once it has stopped.
- Admin → Usage shows a tenant's last 30 days: tokens and cost per
  day, per model, and the runs that spent most (`read_usage_overview`
  in `packages/db/src/usage.ts`).

Not recorded: sandbox time, and the spend of an attempt that crashed
before its first second was stored.

## Audit log

An append-only table of actions.

- **External actions:** what an agent did to an outside system
  (opening a pull request, sending a notification), with an
  idempotency key and the result. Durable recovery can run a step
  again after a restart; checking the key before acting stops the
  action repeating.
- **People's actions:** what users and operators changed in a tenant,
  such as connections, run starts and deletions.

## Telemetry

- Pi Durable emits OpenTelemetry spans and metrics
  (`pi.durable.phase.duration`, `pi.durable.tasks.active`) and reports
  through `onReport`, including `task_parked` for a task that has
  crashed its process too many times.
- Record the Pi Durable version on every run, so failures can be
  matched to upgrades. Its API changes between releases.
- Watch for parked tasks and storage errors.
- Run Pi Durable's storage conformance suite before upgrading.

## Not decided

Trace retention, where telemetry is sent, and which signals the
improvement loop uses first.
