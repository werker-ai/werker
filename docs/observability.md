---
title: Run traces, audit log and telemetry
aliases: [observability, audit log, telemetry, traces]
---

# Run traces, audit log and telemetry

Planned design; none of it is built yet. Each record answers a
different question.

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
