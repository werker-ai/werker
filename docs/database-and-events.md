---
title: Database, queue and live updates
aliases: [postgres, listen notify, pub sub, job queue, multi-tenant]
---

# Database, queue and live updates

Mostly built; see the [spike notes](spike-first-run.md) for what was
tested.

## Postgres, multi-tenant

- Werker uses Postgres, not SQLite.
- Every offering is multi-tenant: a self-hosted instance can serve one
  user, one team or several tenants, the same as the
  [hosted white-label](hosting-plan.md) offering.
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

## Running several runs at once

One server's CPU, memory and sandboxes are shared by every tenant, so
a tenant must not be able to take them all.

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
  - `default_tenant_run_limit`: the running-runs cap for tenants
    without their own; none by default.
  - `sandbox_max_running`: most sandboxes at once on the sandbox host,
    counting running runs and waiting runs whose sandbox keeps
    running; none by default.
- `tenant_limits`, set with
  `pnpm db:tenant-limit --tenant <slug> --max-running-runs <n>` (or
  `--clear`): one tenant's cap.
- The cap counts running runs with a live lease across all workers.
  `claim_next_run()` skips runs of tenants at their cap and claims the
  oldest other run; claims take a transaction lock so two workers
  cannot overshoot a cap. Each run gets its own sandbox (planned), so
  the cap also bounds a tenant's sandboxes.
- Leases are 30 seconds, renewed every 10.

Tested: with a cap of 1 (per tenant, and separately as the instance
default) and 3 runs at once, tenant-a's first run and tenant-b's run
ran together, and tenant-a's second started when its first finished.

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
a query under the tenant's row-level security returned:

- **A tenant's runs** (`watch_runs` in
  `apps/web/src/lib/runs.remote.ts`, a SvelteKit `query.live`). The
  triggers in `packages/db/sql/001_schema.sql` notify `tenant_runs`
  with the tenant ID when a run is queued, changes status, gets its
  agent or workflow, or reports a step; lease renewals do not notify.
  `follow_runs` in `packages/core/src/runs.ts` re-reads the latest 50
  runs and sends the list only when it differs. The runs page, the
  dashboard, the sidebar's count and the notices for finished, failed
  and waiting runs all read this one stream, so a browser tab holds
  one connection for it.
- **A tenant's runs in numbers** (`watch_run_overview`, also a
  `query.live`), open only on the dashboard. It wakes on the same
  `tenant_runs` notifications and re-reads `read_run_overview` in
  `packages/db/src/run-overview.ts`: runs per day for 14 days in the
  viewer's time zone, the last 7 days in summary, and the saved
  workflows and agents run most recently. These are counted in the
  database, so they hold beyond the 50 runs the list sends.
- **One run's events** (`/runs/[id]/events`, server-sent events), open
  only while that run is under way. It sends events after the last one
  the page has, not the whole list.

Limits:

- Each open tab holds one streaming connection, two on the dashboard
  and on the page of a run that is under way. Browsers allow six
  connections per site over HTTP/1.1, so more tabs than that wait for
  a connection; serve the app over HTTP/2 (a reverse proxy does this)
  to lift the limit. Not yet handled in the app.
- A stream checks the user's role when it connects. A role removed
  while a tab is open applies when that tab next connects.

## How LISTEN/NOTIFY behaves

- `LISTEN` belongs to a session, so it needs its own connection, not
  one from a pool.
- Notifications are fire-and-forget and are not replayed. Anything
  sent while a listener is disconnected is lost, so after reconnecting
  every handler is woken as if everything changed.
- Waiting streams also wake on a fallback timeout and re-read, in case
  a notification never arrived.

## Compared with SQLite and polling

SQLite has no pub/sub, so run status, cancellation and scheduling are
found by polling. With Postgres, NOTIFY is the fast path and polling
is only the fallback.
