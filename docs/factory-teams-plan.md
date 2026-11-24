---
title: Factory teams implementation plan
aliases: [factory teams, decision inbox, factory threads]
---

# Factory teams implementation plan

Approved for remote implementation on 2026-11-16. This document
records the agreed scope, not completed functionality. The remote
checkout is the implementation workspace; this local checkout holds
the handoff.

## UI review correction

The imported factory UI was rejected on 2026-11-16 as a
configuration-heavy flow that does not fit the app. See
[UI direction and factory UX gaps](ui.md) for the recovered design
history and the missing template experience. Role presets exist, but
their use still requires manual per-member setup; runtime acceptance
does not establish UX acceptance. Setting member responsibilities,
models and tools below describes necessary configuration, not a
requirement to expose it as an upfront form. Conversational initial
specialisation remains missing; no UI redesign has been applied in
this documentation pass.

## Rooms correction

Superseded on 2026-11-17: the first implementation read "a message
must not invoke every member" and "avoid uncontrolled agent reply
loops" below as one hand-off from the lead to one specialist. The user
asked for rooms as in the source video instead.
[Factory rooms](factory-rooms.md) describes what is built: members
address and ask each other, bounded by a turn limit per user message
rather than by a single hand-off.

## Outcome

Create a factory from agent templates, talk to its lead, let the lead
delegate to a specialist, answer a blocking question in a decision
inbox, and receive the result in the originating thread.

The acceptance path is:

1. Create a factory with a lead and at least one specialist.
2. Set the members' responsibilities, model preferences and tools.
3. Send a task to the lead in a factory thread.
4. The lead delegates to a named specialist through queued work.
5. The specialist requests input; the decision inbox shows the
   question.
6. Answer it; the correct paused run resumes.
7. The specialist's result reaches the thread and the lead can follow
   up.
8. Revisit the factory after a browser/server restart: membership,
   configuration, messages and links to results remain.

Prioritise this complete path over disconnected features. Report what
works, what is incomplete and what is blocked; overnight execution is
not a guarantee of completion.

## Agent templates and persistent teams

Reuse saved agents, extending configuration for model/reasoning
preferences, allowed tools and relevant context references as needed
for the acceptance path. Enforce tool selection in the runtime, not
only in instructions. Respect existing tenant model availability and
capability bindings.

Start with lead and unassigned-member presets. Instantiating a
template creates an independent saved agent; specialising one factory
must not change another factory's agent. Initial presets need not have
their own database table or template-management UI.

A factory has one team, with explicit lead/member membership.
Persistent means saved identity, configuration, equipment and history,
not an always-running process. Existing standalone agents and
workflows must continue to work.

This expands the older design in
[Agents, workflows and factories](agents-workflows-factories.md): a
factory becomes a persistent workspace containing a team, threads,
linked workflows/runs and outstanding decisions, rather than only a
workflow with extra options. It still uses the existing execution
engine; it is not a second orchestration platform.

## Threads and execution

Store factories, members, threads, participants and messages in
Postgres under tenant row-level security. Threads have a subject and
open/archived state. Messages identify their author and intended
recipients, with links to runs and artifacts.

Support a user/lead conversation and focused conversations with named
members. A message must not invoke every member merely because they
belong to the factory or room.

Product messages are distinct from Pi Durable execution transcripts.
Do not automatically publish private reasoning, tool output or
unrelated agent context as team messages.

Add a bounded thread-turn execution path in the existing runtime:

- Persist a message and the work it triggers consistently.
- Queue an addressed agent turn through the current queue/worker
  model.
- Supply its configuration, equipment and relevant thread context.
- Let the lead reply or delegate work through tenant-scoped tools.
- Record the specialist's reply/artifacts and schedule an addressed
  follow-up when appropriate.
- Use stable identities and deduplication for message delivery and
  delegated work; retries must not duplicate messages or delegation.
- Avoid concurrent turns corrupting the same agent/thread context and
  avoid uncontrolled agent reply loops.

Keep deterministic ordered workflows available. Thread participation
and delegation complement them rather than replacing them.

## Decision inbox

Add a tenant-wide Decisions page with a live pending count. Each item
shows the question, originating task/run and agent or workflow, a link
to the run, and an answer form. Factory questions also link to their
thread. Answering keeps the user in the inbox and removes the resolved
item; navigating away or hiding UI is not an answer or approval.

Use existing `needs_input` and pause/resume semantics initially. Other
independent runs can proceed; this does not imply parallel branches in
an existing sequential workflow.

Important existing-code details:

- `packages/db/src/run-reads.ts` limits `list_runs` to the latest 50
  runs. Query outstanding questions separately so older ones are not
  lost.
- `apps/web/src/lib/components/run/needs-input.svelte` currently
  shares a remote form instance and a textarea ID. Multiple inbox
  items need independent form state and unique accessible IDs.
- `runs.resumes` can identify the pause being answered. Check that
  identity and waiting status atomically so a stale tab cannot answer
  a later question on the same run.
- Keep permission checks on reads and submissions, and enforce tenant
  boundaries in the database as well as the web layer.

## Package ownership

- `packages/domain`: shared types and configuration shapes.
- `packages/rules`: deterministic permission/validation decisions.
- `packages/db`: schema, SQL, RLS and persistent records.
- `packages/core`: application use cases and live feeds for the web
  app.
- `packages/connections`: provider/tool binding and sandbox adapters.
- `packages/runtime`: Pi Durable turns, dispatch, coordination and run
  integration. Runtime cannot import core under the current policy.
- `apps/web`: thin remote-function endpoints and Svelte UI using the
  existing primitives. Product copy stays in `lib/messaging.ts`.

Follow existing package boundaries. Reuse the queue, notifications,
shared feeds, run usage, equipment and sandbox execution instead of
introducing another framework.

## Validation and delivery

Cover the acceptance path and regressions for:

- tenant isolation and role permissions;
- model/tool restrictions;
- old outstanding questions beyond the latest 50 runs;
- independent forms and competing/stale answers;
- live message and inbox updates;
- duplicate dispatch and recovery;
- existing agent/workflow execution.

Use the existing package and browser test stack. Run focused checks
while developing, then the relevant integrated type, boundary, lint,
format, test and build checks. Record actual commands and exit codes.
Distinguish simulated/provider-stub tests from live model/sandbox
tests.

Use an independent reviewer after integration, fix findings within
scope and rerun affected checks. Document the final architecture and
remaining limitations without describing incomplete work as built.

Not part of this pass: a template marketplace, autonomous team
self-reconfiguration, factory improvement loops, replacing the durable
storage backend, billing, deployment or a general orchestration
rewrite.

## Remote handoff

- Host: `scott@ganysloth`.
- Checkout: `/home/scott/repos/werkerai`.
- Starting commit: `cde2799ae4262d7dda7a5f3e18470bddcc06ad0f`.
- Implementation branch: `feature/factory-teams`.
- Lead: the existing remote `my-pi` tmux session `werker-smoke`.
- Runbook, progress and final report: `/home/scott/werker-handoff/`.
- Lead session history: `/home/scott/werker-smoke/sessions/`.

The lead and its workers run on the remote host; they do not depend on
this machine, its terminal or a forwarded local authentication agent.
Concurrent editors use separate checkouts/worktrees, with the lead
responsible for integration. Keep a reviewable diff including new
files; do not push or publish changes. Bring changes back after review
rather than overwriting this checkout wholesale.

Attach from another machine:

```sh
ssh -t scott@ganysloth 'tmux attach -t werker-smoke'
```

Preflight verified Node 24, pinned pnpm installation, Docker/Compose,
SSH, tmux, model authentication and a real lead/worker exchange. The
smoke worker ran `pnpm check:boundaries` successfully with zero
violations in 541 source files. The repository remained clean.

The source and Git history were copied, and dependencies installed
with `pnpm install --frozen-lockfile`. `.env` was transferred
separately with mode 600, without displaying its values. Local
databases, durable run files and node_modules were not copied.

Known setup limitations at handoff:

- The copied `.env` has no `WERKER_SANDBOX_HOST`; remote Docker has no
  `runsc` runtime. Sandbox-backed acceptance testing is not yet
  verified. Do not silently substitute plain Docker for gVisor or
  change host infrastructure to hide this gap. Continue other
  implementation/tests and report the limitation if no configured
  sandbox is available.
- The source machine's local Postgres was not running during
  preflight; its saved sandbox settings could not be retrieved.
- The remote Pi session reported an unavailable wiki0 MCP connection.
  This did not block the coding-agent smoke test.

The remote may initialise this checkout's fresh development database
and install project/browser test dependencies. It must not reset
unrelated databases, copy credentials into source control or depend on
this source machine being online.
