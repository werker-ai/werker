---
title: 'Status: what is built and what is not'
description:
  'How far along Werker is on 2026-11-30: what exists, how far each
  part has been tested, what is missing and what is next.'
updated: 2026-12-01
---

Werker is at spike quality. Generating a workflow from a description,
running it durably in a sandbox, sign-in and workspaces work end to
end on one machine, and a private single-server install exists. This
site and Werker's own instance of the app went live on one server on
2026-11-30. The design is still changing, and no hosted service is
open to customers. The deployment facts are from 2026-11-30; the rest
of this page was last checked on 2026-11-26.

A run is one execution of an agent or workflow. A sandbox is an
isolated environment where agents run code. A workspace is one
organisation's separate space. A factory is a team of agents that
takes a request through to a result.

## Works today

"Run end to end" means run by hand through the whole path on one
machine, not in production.

| Area                               | What exists                                                                                                                                                                                                                                            | How far it has been tested                                                                                                                                                    |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Generation                         | Describe work on `/new`; Werker generates an agent or multi-step workflow, saves it and runs it.                                                                                                                                                       | Eight cases run on 2026-11-09, all passed, once each.                                                                                                                         |
| Durable runs                       | Multi-step runs that resume after a crash without redoing finished steps.                                                                                                                                                                              | Run end to end.                                                                                                                                                               |
| Queue and workspace isolation      | Postgres queue with leases, and row-level security per workspace.                                                                                                                                                                                      | Tested by hand. The standard test run has no database, worker or sandbox tests.                                                                                               |
| Run view                           | Live run page and live lists of runs.                                                                                                                                                                                                                  | Run end to end.                                                                                                                                                               |
| Step results                       | A step reports done (markdown summary and files), failed, or needs input, which pauses the run until you answer. Rendered as safe markdown.                                                                                                            | Run end to end.                                                                                                                                                               |
| Saved agents, workflows, schedules | Generation saves what it makes and reuses a fitting agent. Saved workflows can be rerun, edited and scheduled hourly, daily or weekly.                                                                                                                 | Run end to end.                                                                                                                                                               |
| Equipment                          | A step can report the procedure it worked out and that agent's later runs are given it. First version only.                                                                                                                                            | Built; replay without a model is not built.                                                                                                                                   |
| Sign-in, workspaces, roles         | Better Auth sign-in, workspaces and roles. The first user is the instance administrator.                                                                                                                                                               | Run end to end.                                                                                                                                                               |
| Encrypted keys                     | Keys sealed per workspace. The web app cannot open them; only the worker, with the install's master key, can.                                                                                                                                          | Run end to end.                                                                                                                                                               |
| Connections                        | Admin → Connections: connect, check, update and disconnect model providers, GitHub, HTTP APIs and remote MCP servers, with direct keys or tokens. No OAuth or app catalogue. A run whose connection does not offer its model is refused at queue time. | Saving and testing a connection has run on one machine. Checks against real accounts are still needed.                                                                        |
| Capabilities                       | A capability is a named tool bound per workspace: `classify@1` and `shell@1`.                                                                                                                                                                          | Tested by hand.                                                                                                                                                               |
| Docker sandboxes                   | One gVisor sandbox per run over Docker and SSH; network only through an allowlisting gateway.                                                                                                                                                          | Run end to end.                                                                                                                                                               |
| Daytona sandboxes                  | An administrator can use Daytona instead of a Docker host, with a sealed API key. No key references. Git through a GitHub App connection.                                                                                                              | Run on Daytona once (2026-11-23, without network). Allowed-sites network and limits not run.                                                                                  |
| Docker Cloud Sandboxes             | A third choice, with a sealed Docker ID and token. No key references. Git through a GitHub App connection.                                                                                                                                             | Adapter run against Docker by script (2026-11-24, without network). Not yet run through a worker.                                                                             |
| Sandbox settings and images        | Admin → Sandboxes sets host, limits, concurrency and network, lists start images and what each has installed; planning picks the image.                                                                                                                | Image selection run on Docker Cloud Sandboxes and Daytona, not on Docker with gVisor.                                                                                         |
| Self-host install                  | `deploy/install.sh` starts a private single-server install with generated secrets, a setup screen and an optional HTTPS domain. See [self-hosting](/docs/self-hosting).                                                                                | Install, setup and testing a connection ran on one machine. A complete AI run on a fresh install, HTTPS, restore and upgrades have not.                                       |
| Deployment on Coolify              | This site and Werker's own instance, as two applications on one server, over HTTPS.                                                                                                                                                                    | Schema applied, first administrator created and connections added (2026-11-30). A sandboxed run worked, and runs, connections and a project survived a redeploy (2026-11-30). |
| Usage, audit, traces               | Tokens and estimated cost per run; an append-only audit log in Admin → Audit; a Trace tab per run. See [observability](/docs/costs-and-traces).                                                                                                        | Audit seen recording real runs on Daytona (2026-11-23). Traces seen with fixture rows only, not a real run.                                                                   |
| Metrics per piece of work          | Volume, success, typical cost and time, and how often a person stepped in, by workflow, agent, factory, version, model or task.                                                                                                                        | Seen in a browser against local runs.                                                                                                                                         |
| Versions and history               | Every saved change to an agent, workflow, factory or role preset is a numbered version; a History sheet restores one as a new version.                                                                                                                 | Unit, component and database tests only; not seen in a browser.                                                                                                               |
| Step accounts and interventions    | A step can list what it checked, assumed and worked around; interventions are counted.                                                                                                                                                                 | The step prompt has not been run on a real model.                                                                                                                             |
| Scores                             | A `classify@1` judge answers questions you set about sampled finished runs.                                                                                                                                                                            | No real judge call made; not seen in a browser.                                                                                                                               |
| Other web app parts                | Dashboard, settings, files page, visitor analytics without IP addresses or cookies, a `/how-it-works` map.                                                                                                                                             | Built; no separate test record.                                                                                                                                               |

## Known gaps

In order of importance.

1. **Generation quality is measured only once.** Eight cases passed,
   one run each, on 2026-11-09. Reliable generation is the central
   claim, and one pass per case gives no pass rate. Repeated runs per
   case and harder cases are the next measurement.
2. **Runs cannot move between worker machines.** Durable run state is
   a SQLite file on the worker's disk. If a run's lease expires and a
   worker on another machine claims it, that worker does not have the
   run's history, and the file is not held to its workspace the way
   database rows are. Run one worker machine for now.
3. **The audit trail is incomplete.** Not yet recorded: factory
   conversations, idempotency keys for external actions, the Pi
   version used for each run, and retention for run traces.
4. **The backend has few automated tests.** Row-level security, the
   worker, capabilities, sandboxes, schedules and the usage and
   overview queries were checked by hand, and the standard test run
   includes no database, worker or sandbox tests. A change can break
   them unnoticed.
5. **The web app and worker stop when the database restarts.** A
   dropped database connection ends both processes instead of
   reconnecting. This matters in any deployment, including Werker's
   own.

## Not started

- Replaying an equipment procedure as a program with no model in the
  loop.
- Triggers on incoming work.
- Verification of results.
- The improvement loop that proposes changes to a definition from low
  scores and workarounds. Scoring and versions exist to review and
  undo a change, but nothing proposes changes yet.
- Instance model connections shared with workspaces, for a cloud
  offering.
- Workspaces bringing their own sandbox host.
- Live previews of dev servers that agents run inside sandboxes.
- Credits and billing. See [pricing](/pricing).
- A hosted service for customers.
- Automatic upgrades and password recovery in the self-host install,
  and a scheduled backup. Since 2026-11-30 schema changes are numbered
  migrations, applied on start; upgrading an install has not been
  rehearsed.

## Factories

A factory has saved teams of agents, rooms where members address and
ask each other, a workspace-wide inbox for paused runs, and starters
(a saved team and room settings to start a new factory from).

The factory interface is still being redesigned. Today it asks you to
configure each member before the work starts, where the intended
design starts from a template. The team is written in one model call,
not through a conversation with you. Checks so far used a model only,
not live sandboxes. Starters are covered by unit, component and
database tests only, with no confirmed browser check. Expect the
factory screens and behaviour to change.

## What is being worked on next

In this order:

1. Letting runs move between worker machines, before running more than
   one worker machine.
2. A fuller audit trail and automated backend tests.
3. The not-started list above, once workflows finish reliably.
