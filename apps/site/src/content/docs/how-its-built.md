---
title: How it's built
description:
  What Werker is made of, how runs stay durable on Postgres, and the
  architectural limits that matter before you run or trust it.
updated: 2026-12-01
aliases: [web app and worker, processes, durable runs, known limits]
---

# How it's built

Werker is two processes and one Postgres database. A web app serves
the interface and a worker executes runs; Postgres holds the data, the
work queue and the live-update signals, so there is no separate queue
or cache service to run. The main limit is that a run's durable state
is a file on the worker's own disk, so a run cannot move between
worker machines. The whole system is spike quality: it works end to
end on one machine, and Werker's own instance is live on one server.

## The two processes

A run is one execution of an agent or workflow. A tenant is one
organisation's separate set of data, users and settings.

| Process | What it is                       | What it does                                                                                                                                                                                                                                        |
| ------- | -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Web app | SvelteKit 3 and Svelte 5 on Node | Serves the interface and sign-in. Starts runs by adding rows to Postgres. Streams live updates to the browser. It cannot open stored provider keys.                                                                                                 |
| Worker  | A Node process                   | Claims queued runs from Postgres, runs each in the Pi agent harness under Pi Durable, starts and stops sandboxes, writes run events, usage, traces and totals. Holds the install's master key, so it is the only process that can open stored keys. |

A sandbox is an isolated environment where an agent can run code and
produce files. A worker can run several runs at once. An instance
admin sets the limit per worker and per tenant in the database, and
workers re-read it without a restart.

## Postgres as database and queue

- **Tenancy:** every tenant table uses row-level security, and the app
  connects as a restricted role.
- **Queue:** a run is a row. Workers claim rows with
  `FOR UPDATE SKIP LOCKED`, so several workers can claim at once
  without taking the same run.
- **Wake-up:** a trigger sends `NOTIFY` when a run is queued, and
  workers `LISTEN`. A slow poll is the fallback, because notifications
  are not replayed if a listener was disconnected.
- **Leases:** a claimed run holds a 30 second lease, renewed every 10
  seconds. A run whose worker died can be claimed again when its lease
  expires.

## How runs stay durable

Pi Durable runs each run as a durable task and resumes it after a
crash without redoing finished work. Workflows run as one durable
task, with each step in its own child conversation. Resuming after a
crash is built and has been tested by hand on one machine only.
Durable state for a run is a SQLite file on the worker's disk, not in
Postgres. Run events, step results, usage, traces and totals are
written to Postgres.

## Live updates in the browser

- **Lists of runs** (the runs page, dashboard and sidebar) follow the
  database through one SvelteKit live query per browser tab. The
  server re-reads on a `NOTIFY`, sends only a changed result, and
  re-checks the session about once a minute.
- **A run in progress** streams its events to its page over
  server-sent events.
- **Limit:** over HTTP/1.1 a browser allows six connections per site,
  so many open tabs can wait. Serving the app over HTTP/2, for example
  through a reverse proxy, lifts this. Werker does not handle it
  itself.

## Packages and enforced boundaries

The code is split into packages, each with a list of the packages it
may depend on. A checker runs in CI and fails the build on any import
outside that list, on a third-party library used outside its owner,
and on SQL outside the database package. It also enforces size limits
on functions and files and naming rules. It checks import direction
and responsibility, not behaviour.

| Package         | Owns                                                                                            |
| --------------- | ----------------------------------------------------------------------------------------------- |
| domain          | Shared types and a registry of every part the platform has. No dependencies.                    |
| rules           | Deterministic decisions over those types, with no model calls or storage.                       |
| db              | All Postgres access, migrations, row-level security, the queue and listen connection.           |
| connections     | Model providers, sandbox providers, service and MCP calls, sealed secrets, capability bindings. |
| auth            | Sign-in, sessions, tenants and roles.                                                           |
| core            | The use cases the apps call.                                                                    |
| runtime         | The run engine: claiming, the Pi harness, workflows, sandboxes, traces and totals.              |
| ui              | The theme, logo and interface primitives used by the web app and this site.                     |
| web app, worker | Thin apps: the web app calls core, the worker starts the runtime.                               |

## Third-party pieces

| Piece                                               | Used for                                                                          |
| --------------------------------------------------- | --------------------------------------------------------------------------------- |
| Better Auth                                         | Sign-in and organisations (an organisation is a tenant), with email and password. |
| Pi agent harness and Pi Durable                     | Running agents and making runs durable.                                           |
| gVisor over Docker, Docker Cloud Sandboxes, Daytona | Sandbox hosts. gVisor over Docker is the default.                                 |
| shadcn-svelte primitives and Tailwind CSS 4         | The interface components and styling.                                             |

Each owner package is the only place its library may be imported, so
replacing one touches one package.

## Licence

MIT. The source is at
[github.com/werker-ai/werker](https://github.com/werker-ai/werker).

## What CI runs

Formatting, linting, the package boundary and size checks, Svelte and
TypeScript checks, the test suite, a production build, and
documentation index and lint checks. Tests need no credentials.

## Known architectural limits

- **Runs cannot move between worker machines.** If a run's lease
  expires and a worker on another machine claims it, that worker lacks
  the run's history. The SQLite file is also not tied to its tenant
  the way Postgres rows are. Run one worker machine until this
  changes.
- **The web app and worker stop when the database restarts.** A
  dropped connection ends both processes instead of reconnecting. This
  is not fixed yet.
- **Little automated testing of the backend.** Tenant isolation, the
  worker, capabilities, sandboxes, schedules and the usage queries
  were tested by hand. The standard test run starts no database,
  worker or sandbox. Some database tests run against a disposable
  Postgres when switched on.
- **No telemetry yet.** Health signals through OpenTelemetry are
  planned, as is recording the Pi Durable version per run. See
  [costs and traces](costs-and-traces.md).
- **Schema changes.** Since 2026-11-30 each change is a numbered
  migration, applied on start. A database made before then is not
  safely upgraded in place.

See also [self-hosting](self-hosting.md),
[security](../pages/security.md) and [status](../pages/status.md). The
detail is in the [engineering docs](engineering/architecture.md).
