---
title: Status and next steps
aliases: [roadmap, progress, gaps, next steps, todo]
---

# Status and next steps

Where Werker stands against its goals, and what to work on next.
Updated 2026-11-09. Everything built so far is spike quality: tested
end to end by hand, not yet hardened.

## Goals

- Describe the work; Werker builds the agents and workflow and runs
  them. No wiring blocks by hand.
- Agents do real work in sandboxes ([sandboxes](sandboxes.md)).
- Runs survive crashes and resume without redoing finished work.
- Multi-tenant in every offering
  ([tenancy and access](tenancy-and-access.md)).
- Agents, then workflows, then factories
  ([agents, workflows and factories](agents-workflows-factories.md)).
  Build small: make workflows finish reliably first, then triggers,
  then improvement from real run histories.
- Self-hosting ships first, then hosted white-label, then cloud with
  credits ([hosting plan](hosting-plan.md)).

## Built

- **Packages with enforced boundaries** and naming checks
  ([architecture](architecture.md), [guardrails](guardrails.md)).
- **Postgres queue** with row-level security per tenant,
  `LISTEN`/`NOTIFY` and leases
  ([database and events](database-and-events.md)).
- **Durable runs** in Pi Durable, resuming after a crash; durable
  multi-step workflows; workflows generated from a description
  ([spike notes](spike-first-run.md)).
- **Live run view** over server-sent events.
- **Encrypted keys** per tenant, sealed with the install's master key.
- **Queue-time model check:** a run whose connection does not offer
  its model is refused.
- **Sign-in, tenants and roles** with Better Auth and its organization
  plugin ([tenancy and access](tenancy-and-access.md#whats-built)).
- **Capabilities bound per tenant:** `classify@1` (Jev through
  TypeSafe) and `shell@1`; Code Mode scripts see tool names, never
  providers ([capabilities](capabilities.md#whats-built)).
- **Several runs per worker** with operator-set caps per tenant,
  stored in the database
  ([database and events](database-and-events.md#running-several-runs-at-once)).
- **One gVisor sandbox per run** over Docker and SSH; network only
  through an allowlisting gateway; keys passed by reference; retried
  deletes and a sweep for leftovers
  ([sandboxes](sandboxes.md#whats-built-docker-with-gvisor)).
- **Web app shell:** dashboard, runs, settings and admin, on SvelteKit
  remote functions.

## Gaps, most important first

1. **The core bet is unmeasured.** Nothing checks whether generated
   workflows are good enough to run without editing. A small set of
   descriptions with a pass/fail check per result would show it.
2. **The generator's brief is out of date.**
   `packages/runtime/src/workflow.ts:47` tells step agents they cannot
   read files or call external services. With `shell@1` bound (and the
   gateway on) they can, so generated workflows never plan to use
   files, commands or network. The brief should come from the tools
   the run actually has.
3. **Runs cannot move between worker machines.** Durable run state is
   a SQLite file on the worker's disk (`data/runs/<id>.sqlite`). If a
   run's lease expires and a worker on another machine claims it, that
   worker does not have the run's history. It is also not held to its
   tenant the way Postgres rows are by row-level security.
4. **No usage, audit or telemetry records.** The hosting plan calls
   for recording usage per run (model tokens, sandbox time) from day
   one; [observability](observability.md) calls for an append-only
   audit log with idempotency keys (so a restart does not repeat
   external actions) and the Pi version per run. None of it exists.
5. **Runs cannot be started from the web app.** Only `pnpm enqueue`
   queues runs, so "describe the work" is not in the product yet.
6. **Not started:**
   - equipment (saving a procedure an agent worked out, and replaying
     it);
   - factory triggers, verification and the improvement loop;
   - instance connections that the operator shares with tenants (for
     the cloud offering);
   - the instance operator role;
   - a self-host install script;
   - credits and billing.
7. **Little automated testing of the backend.** Row-level security,
   the worker, capabilities and sandboxes were tested by hand;
   `pnpm verify` runs no database, worker or sandbox tests.

## Suggested order

1. Gaps 2 and 5: an accurate generator brief, and queuing a run from
   the web app.
2. Gap 1: a small check of generation quality, as the evidence for the
   core bet.
3. Gap 3, before running more than one worker machine.
4. Gaps 4 and 7.
5. Gap 6, once workflows finish reliably.
