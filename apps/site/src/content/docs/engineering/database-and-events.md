---
title: Database, queue and live updates
description:
  'How runs are queued, claimed, resumed and followed live, on
  Postgres.'
updated: 2026-12-01
aliases: [postgres, listen notify, pub sub, job queue, multi-tenant]
---

# Database, queue and live updates

How runs are queued, claimed, resumed and followed live.

## Postgres, with many workspaces

- Werker uses Postgres, not SQLite.
- Every offering can hold many workspaces: a self-hosted instance can
  serve one user, one team or several workspaces, the same as the
  [hosted offerings](https://github.com/werker-ai/werker/issues/77).
- Postgres provides the two things below that SQLite does not:
  row-locking for a shared queue and LISTEN/NOTIFY for pub/sub.

## Work queue

Runs are rows in a table. Workers claim them with one statement, for
example (table and column names are illustrative):

```sql
UPDATE runs SET status = 'running', started_at = now()
WHERE id = (
  SELECT id FROM runs
  WHERE status = 'queued'
  ORDER BY queued_at
  FOR UPDATE SKIP LOCKED
  LIMIT 1
)
RETURNING id;
```

- `FOR UPDATE SKIP LOCKED` lets several workers claim at once: a row
  locked by one claimant is skipped by the others, so none block and
  none get the same row.
- A trigger on insert calls `pg_notify('<channel>', '')`. Workers
  `LISTEN` on that channel and drain the queue when notified.
- A slow fallback poll drains the queue as well, because a
  notification can be missed (see below).
- On start and after every reconnect a worker drains once, to pick up
  anything queued while it was not listening.
- `pg_try_advisory_lock` can limit a queue to a single worker when
  that is wanted, for example while debugging. The lock is released
  when the holder's connection drops.

## Durable runs

Each run has its own Pi Durable storage, a SQLite file at
`data/runs/<run id>.sqlite` (ignored by Git). A workflow is one
durable task (`werker.workflow` in
`packages/runtime/src/workflow.ts`): each step is an agent in a child
conversation the task owns, earlier steps' outputs are added to the
next step's prompt, and the checkpoint holds the step index, the
outputs so far and the current step's conversation ID. A run's lease
is 30 seconds; when a worker dies, another claims the run again (the
attempt number goes up) and the run resumes from its storage.

Model keys are stored sealed in `secrets` (see
[integrations](integrations.md)). The worker holds only
`WERKER_SECRET_KEY`, opens a run's key when the run starts and passes
it to pi-ai, whose environment lookup is off. A model the connection's
adapter does not list is refused when the run is queued.

Pi Durable 1.5.0 removed `viewState()`; `watch()` replaces it.

## Running several runs at once

One server's CPU, memory and sandboxes are shared by every workspace,
so a workspace must not be able to take them all.

Settings live in the database, not environment variables, so the
operator can change them without a restart; workers re-read them
whenever they look for work. An instance admin sets them in Admin →
Sandboxes. The app role can read them but not write them: the web app
changes them through `update_instance_settings()` after checking the
user is an instance admin.

- `instance_settings` (one row):
  - `worker_concurrency`: runs one worker executes at once (default
    1). A machine can override it with `WERKER_WORKER_CONCURRENCY`,
    since it depends on that machine's size.
  - `default_workspace_run_limit`: the running-runs cap for workspaces
    without their own; none by default.
  - `sandbox_max_running`: most sandboxes at once on the sandbox host,
    counting running runs and waiting runs whose sandbox keeps
    running; none by default.
- `workspace_limits`, set with
  `pnpm db:workspace-limit --workspace <slug> --max-running-runs <n>`
  (or `--clear`): one workspace's cap.
- The cap counts running runs with a live lease across all workers.
  `claim_next_run()` skips runs of workspaces at their cap and claims
  the oldest other run; claims take a transaction lock so two workers
  cannot overshoot a cap. Each run gets its own sandbox, so the cap
  also bounds a workspace's sandboxes.
- Leases are 30 seconds, renewed every 10.

## Live updates (pub/sub)

1. A table trigger calls `pg_notify` on a channel. The payload is
   optional and can name a key, such as a run ID.
2. Each process holds one dedicated `LISTEN` connection and dispatches
   notifications to the handlers registered for each channel.
3. A handler bumps a version counter for the key, debounced so a burst
   of changes causes one wake.
4. A stream waiting for that key wakes and re-reads from the database,
   then sends the result to the browser.

In this pattern a notification signals that something changed and the
data is read with a query. Because notifications can be lost (below),
the query is what keeps the result correct.

### What is live in the web app

Built. Two streams, both woken by `NOTIFY` and both sending only what
a query under the workspace's row-level security returned:

- **A workspace's runs and decisions** (`/runs/activity`, server-sent
  events with a `runs` and a `decisions` feed, read through
  `workspace_activity` in
  `apps/app/src/lib/run/workspace-activity.ts`). The triggers in
  `packages/db/sql/001_schema.sql` notify `workspace_runs` with the
  workspace ID when a run is queued, changes status, gets its agent or
  workflow, or reports a step; lease renewals do not notify.
  `follow_runs` in `packages/core/src/feeds/run-feeds.ts` re-reads the
  latest 50 runs and sends the list only when it differs. The
  sidebar's count, the header's list of runs in progress and waiting,
  and the notices for finished, failed and waiting runs, the dashboard
  and the decisions page all read this one stream, so a browser tab
  holds one connection for it. The runs page shows one page of every
  run (`get_runs_page`) and reads that page again when the stream
  reports a change (`follow_runs` in
  `apps/app/src/lib/run/follow-runs.ts`).
- **One run's events** (`/runs/[id]/events`, server-sent events), open
  only while that run is under way. It sends events after the last one
  the page has, not the whole list.

- **A factory's status** (`follow_factory_status` in
  `packages/core/src/factories/status.ts`, sent as `status` on a
  factory's and a room's activity stream). Woken by `workspace_runs`,
  `factory_messages_changed` and `factory_threads_changed`; re-reads
  the factory's turns queued, running or waiting, open asks, each
  room's state, today's cost and its project (`read_factory_status` in
  `packages/db/src/factories/status.ts`). A room's own stream also
  wakes on `workspace_runs`, so its turns' states change as their runs
  start and end.

### Which kind of stream a page uses

A browser allows six connections to one host over HTTP/1.1, shared by
every tab, and a stream holds one for as long as it is open.

- **Always open, in the layout:** `/runs/activity`, one event stream
  for the workspace's runs and decisions. The layout subscribes for as
  long as the tab is open; pages that follow runs subscribe to the
  same store, so they open nothing more.
- **Not used for anything always open:** `query.live`. SvelteKit
  closes a `query.live` stream only when the browser garbage-collects
  the query, so one stays open for an unpredictable time after it is
  left.
- **Opened by a page:** server-sent events from `event_stream`
  (`apps/app/src/lib/server/live/event-stream.ts`), read with
  `live_events` (`apps/app/src/lib/live-events.ts`), which closes the
  connection when the page is left. The page reads its data once with
  an ordinary query and then follows the stream. The factories index
  (`/factories/activity`), a factory (`/factories/[id]/activity`) and
  a room (`/factories/[id]/threads/[thread_id]/activity`) do this.
- **Why (2026-11-25):** the factories index and each room used
  `query.live`. Opening a few rooms left enough streams open to use
  all six connections, and every later request waited: the app stopped
  responding until one was collected. On 2026-12-02 the layout's two
  `query.live` streams and a run page's own stream used up the six
  with three tabs open, so they became the one `/runs/activity`
  stream.

How the runs stream is shared and guarded:

- **One read per workspace and change.** Every stream following the
  same workspace in a web process shares one listener and one query
  per change (`SharedFeed` in
  `packages/core/src/feeds/shared-feed.ts`); the first stream starts
  it and the last one to close stops it.
- **Access is checked again.** A stream outlives the request that
  opened it, so before a value is sent the session is read again, at
  most once a minute (`while_permitted` in
  `apps/app/src/lib/server/live/live.ts`). Signing out, losing the
  role or leaving the workspace ends the stream. The run-events stream
  is checked only when it opens; it closes when its run stops.
- **The dashboard opens no stream of its own.** Its numbers are a
  plain query (`get_run_overview`, counted in the database by
  `read_run_overview` in `packages/db/src/runs/overview.ts`) that the
  page reads again whenever the runs stream reports a change.

Workflow events carry what they are about in `run_events.data`
(`RunEventData` in `packages/domain/src/runs.ts`): generating,
generated with the steps, a step's change with its reason, and a
step's output. The run page follows steps from that and never parses
an event's text.

Limits:

- Each open tab holds one streaming connection, two on the page of a
  run that is under way. Browsers allow six connections per site over
  HTTP/1.1, so more tabs than that wait for a connection; serve the
  app over HTTP/2 (a reverse proxy does this) to lift the limit. Not
  handled in the app.

## How LISTEN/NOTIFY behaves

- `LISTEN` belongs to a session, so it needs its own connection, not
  one from a pool.
- Notifications are fire-and-forget and are not replayed. Anything
  sent while a listener is disconnected is lost, so after reconnecting
  every handler is woken as if everything changed.
- Waiting streams also wake on a fallback timeout and re-read, in case
  a notification never arrived.

## Limits

- Durable state is a local SQLite file, so a worker on another machine
  that claims an expired run does not have its history
  ([#5](https://github.com/werker-ai/werker/issues/5)).
- The pools have no `error` handler, so a dropped idle connection can
  end the process
  ([#6](https://github.com/werker-ai/werker/issues/6)).
- HTTP/2 for the six-connection limit is left to a reverse proxy.

## Compared with SQLite and polling

SQLite has no pub/sub, so run status, cancellation and scheduling are
found by polling. With Postgres, NOTIFY is the fast path and polling
is only the fallback.
