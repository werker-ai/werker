---
title: Database, queue and live updates
aliases: [postgres, listen notify, pub sub, job queue, multi-tenant]
---

# Database, queue and live updates

Planned design; nothing here is built yet.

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
