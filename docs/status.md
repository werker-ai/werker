---
title: Status and next steps
aliases: [roadmap, progress, gaps, next steps, todo]
---

# Status and next steps

Where Werker stands against its goals, and what to work on next.
Updated 2026-11-24. Everything built so far is spike quality: tested
end to end by hand, not yet hardened.

## Active implementation

Approved 2026-11-16:
[factory teams and the decision inbox](factory-teams-plan.md). The
implementation is a spike of saved factory teams, rooms where members
talk to each other ([factory rooms](factory-rooms.md)), and a live
tenant-wide inbox for paused runs. The model-only factory evals
exercise a lead asking a specialist, a specialist asking the user
through the inbox, and a lead asking two specialists in one room. Live
sandbox-backed verification is deferred to the local machine. See the
plan and remote handoff for limitations. The implementation is not
hardened or deployed.

The factory UI is **not accepted**: it exposes per-member
configuration before the work and does not provide the intended
template-led start. On 2026-11-24 three things were added toward it:
saved [starters](ui.md#starters-2026-11-24), a team
[written from the brief](ui.md#team-from-the-brief-2026-11-24), and
`/new` [making a team](ui.md#a-team-from-new-2026-11-24) when the
description asks for one. The team is one model call, not a
conversation with the person. Each was run once on a real model in a
browser on 2026-11-24; none has been reviewed by the user.
[UI direction and factory UX gaps](ui.md) records the earlier design
decisions and the corrective work still needed. Runtime evals do not
validate this first-use experience.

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
- Self-hosting ships first, then a hosted instance the operator uses
  to learn what runs cost, then hosted for customers
  ([hosting plan](hosting-plan.md)).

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
- **Live lists of runs:** the runs page, dashboard and sidebar follow
  the database through one SvelteKit live query per tab, with step
  progress, durations, and a notice when a run finishes, fails or
  waits for the user
  ([what is live](database-and-events.md#what-is-live-in-the-web-app)).
- **Encrypted keys** per tenant. The web app seals them with a public
  key and cannot open them; only the worker, which holds the install's
  master key, can.
- **Connection management:** model providers, GitHub, HTTP APIs and
  remote MCP servers can be connected, checked, updated and
  disconnected through Admin → Connections. Service tools resolve
  tenant credentials in the worker; Git uses a sandbox gateway. Direct
  keys/tokens only, not OAuth or a hosted app catalog. See
  [integration onboarding and remaining gaps](integrations.md). Live
  account verification is still needed.
- **Self-host install:** `deploy/install.sh` builds and starts a
  private single-server install with generated secrets, a
  first-administrator setup screen and an optional HTTPS domain. See
  [self-hosting](self-hosting.md). Install, setup, and saving and
  testing a connection have run end to end on one machine; a complete
  AI run on a fresh install, the HTTPS option, restore and upgrades
  have not.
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
- **Daytona sandboxes:** an instance admin can run sandboxes on
  Daytona instead of a Docker host, with a sealed API key. No key
  references or Git from those sandboxes. Run on Daytona once
  (2026-11-23, generation evals, no network); the allowed-sites
  network and limits have not been
  ([sandboxes](sandboxes.md#whats-built-daytona-hosted)).
- **Docker Cloud Sandboxes:** a third choice in Admin → Sandboxes,
  with a sealed Docker ID and access token. No key references or Git.
  The adapter was run against Docker by script (2026-11-24, no
  network); not yet run through a worker, and the allowed-sites
  network needs the Docker account to deny by default first
  ([sandboxes](sandboxes.md#whats-built-docker-cloud-sandboxes-hosted)).
- **Web app shell:** dashboard, runs, settings and admin, on SvelteKit
  remote functions.
- **Step results:** steps report done (markdown summary and files
  copied out of the sandbox), failed, or needs input, which pauses the
  run until the user answers; results render as safe markdown with
  tables, charts and file previews
  ([step results](agents-workflows-factories.md#step-results)).
- **Instance admin and sandbox settings:** the first user is the
  instance admin (Better Auth admin plugin); Admin → Sandboxes sets
  the sandbox host, limits per sandbox, how many at once, and network,
  and shows the host's CPUs and memory
  ([sandboxes](sandboxes.md#whats-built-docker-with-gvisor)).
- **Sandbox images:** Admin → Sandboxes lists the images a sandbox can
  start from; a worker starts one from each and records what is
  installed; planning picks the image for the work, each agent is told
  what its image has, and the pick stays with the saved agent,
  workflow or factory member. Run on Docker Cloud Sandboxes and
  Daytona, not on Docker with gVisor
  ([sandboxes](sandboxes.md#images),
  [check](generation-check.md#sandbox-image-check)).
- **Projects (2026-11-27):** each workflow, agent and factory keeps a
  folder of files between runs, with a version for each save; a run
  starts with it in `/work`, and `/files` browses and downloads it
  ([projects](projects.md)). The files a step names are files of its
  project's version; they are no longer copied into the database.
- **Seeing a project running (2026-11-27):** Run it, in a project's
  drawer on `/files`, starts a version in a sandbox of its own and
  links to the site at the sandbox provider's address; it stops after
  30 minutes or when stopped. Run on Docker Cloud Sandboxes; written
  but not run for Daytona; not available on Docker with gVisor
  ([projects](projects.md#seeing-a-project-running)).
- **Saved agents and workflows:** generation saves the agents and
  workflow it makes, reusing a saved agent whose role fits; a saved
  workflow can be run again and its agents edited
  ([agents, workflows and factories](agents-workflows-factories.md)).
- **Shaping on `/new`, first version (2026-11-27):** described work is
  shaped with the person before it is saved: one card of questions
  with recommended answers, a brief to approve (what is made, what
  done means, what was assumed), "just do it now" at either, and a web
  lookup when the description names something worth checking. The
  brief's "done means" and "assumed" are saved with the work and given
  to its steps. Run five times on a real model, two of them in a
  browser; no eval covers it
  ([shaping](ui.md#shaping-on-new-2026-11-27)).
- **`@` mentions and `/` commands, first version (2026-11-27):** on
  `/new`, `@` picks connections, saved agents and workflows, and a
  project to work in, and `/agent`, `/workflow`, `/factory`, `/now`
  and `/schedule` set what is made, skip shaping or set the schedule.
  The picks travel as data, are checked against the tenant and role,
  kept on the run (`runs.picks`, `runs.project_id`) and given to the
  planner as instructions; a mentioned project is loaded and saved
  back. In a factory room `@` addresses members, `/status` asks the
  lead for a report and `/stop` stops the room's exchange. Mentions
  show as badges in the text. One real `/new` run (a search provider,
  a project and `/now`) and the room commands were checked in a
  browser; the other commands and mention kinds have unit and
  component tests only
  ([mentions and commands](ui.md#-mentions-and--commands-2026-11-27)).
- **Equipment, first version:** an agent's step can report the
  procedure it worked out; its later runs are given it
  ([equipment](agents-workflows-factories.md#equipment)).
- **Schedules:** a saved workflow or agent runs every hour, day or
  week ([schedules](agents-workflows-factories.md#schedules)).
- **Usage per run:** tokens and estimated cost per model, on the run
  page and in Admin → Usage ([usage](observability.md#usage)).
- **Audit log:** an append-only record of what people, Werker and
  agents did, with the things each event touched, in Admin → Audit
  ([audit log](observability.md#audit-log)). Seen recording real runs
  on Daytona on 2026-11-23.
- **Run traces and the cost of a unit of work (2026-11-23):** one span
  per model turn and tool call in `run_spans`, written by the worker;
  a Trace tab on the run page and an Observability area
  (`/observability`) ported from my-pi's pi-observability; cost per
  step, agent, workflow and factory; prices for sandbox time and
  service calls in Admin → Sandboxes
  ([cost of a unit of work](observability.md#the-cost-of-a-unit-of-work),
  [run traces](observability.md#run-traces)). Seen in a browser with
  fixture rows only, not with a real run.
- **Metrics per piece of work (2026-11-26):** volume, success, typical
  cost, typical time working and how often a person stepped in, per
  piece of work (a run, or one request to a factory), with the change
  from the period before; on Observability → Overview and on each
  workflow's, agent's and factory's page, with a factory's rooms
  compared, the metrics split by saved version, model or task, and
  what 100 and 1,000 more would cost. Read from `run_totals`, one row
  per run written by the worker, which Costs now reads too
  ([metrics per piece of work](observability.md#metrics-per-piece-of-work)).
  Seen in a browser against the local database's runs.
- **Versions, history and restore (2026-11-24):** each saved change to
  an agent, workflow, factory or role preset is kept as a numbered
  version with who made it; a History sheet shows what changed and
  restores an earlier version as a new one
  ([versions](definition-versions.md)). Tested by unit, component and
  disposable-Postgres tests; not seen in a browser.
- **Factory starters (2026-11-24):** save a factory's team and room
  settings as a starter, start a new factory from one, update the
  starter from a factory ([starters](ui.md#starters-2026-11-24),
  [factory rooms](factory-rooms.md)). Tested by unit, component and
  disposable-Postgres tests; not seen in a browser.
- **A step's account and interventions (2026-11-24):** a done step can
  list what it checked, assumed and worked around; runs with
  workarounds are badged; interventions (answers, stops and reruns
  after a failure) are counted per run and per agent, workflow and
  factory from the audit log
  ([the agent's account](agents-workflows-factories.md#the-agents-account),
  [interventions](observability.md#interventions)). The step prompt
  has not been run on a real model; not seen in a browser.
- **How it works maps (2026-11-25):** `/how-it-works` draws how work
  moves through Werker and how the code fits together, from the
  registry and the boundary policy; tests fail when either changes and
  the map does not ([maps](maps.md)).
- **Scores (2026-11-24):** a `classify@1` judge answers tenant-set
  questions about a sample of finished runs, pass or fail; pass rates
  and failing runs in Observability → Scores, verdicts on the run page
  ([scores](scores.md)). No real judge call has been made; not seen in
  a browser.
- **Factory page and room redesign (2026-11-27):** the factory page
  has a one-line purpose, a folded brief (`factories.brief`), a live
  status strip (each member's state, what waits on the person, cost
  today), Work and Metrics tabs, conversations with state and last
  message, a "Waiting on you" card answered in place and a project
  card with Run it. A room is laid out like a chat (only the feed
  scrolls, composer pinned), with member colours and marks, bubbles,
  messages between members folded into one line, live rows, a side
  panel and no toasts for its own turns
  ([ui](ui.md#factory-page-and-room-redesign-2026-11-27),
  [factory rooms](factory-rooms.md#what-the-room-shows)). Unit and
  component tested; checked in a browser on the local factory, light
  and dark, wide and 400px. Not checked: a question waiting for the
  person in a real run, and `/stop` from the panel.
- **A factory's team from its brief (2026-11-24):** a new factory's
  members are written by one run from the description
  ([team from the brief](ui.md#team-from-the-brief-2026-11-24),
  [creation](agents-workflows-factories.md#a-factorys-team-from-its-brief)).
  Run on a scripted model only, not a real one; not seen in a browser.
- **Public site (2026-11-26):** the landing page, ten pages about
  Werker and a blog as a separate static app, `apps/site`, with each
  page also served as markdown and an `llms.txt` index; the theme and
  UI primitives moved to `packages/ui`; the site's page views are
  recorded by the app ([public site](site-plan.md)). Built and
  screenshotted locally; not deployed, and the pages' text has not
  been reviewed.
- **Projects page:** every project, with its files and versions
  (`/files`; [projects](projects.md)).
- **Visitor analytics:** page views without IP addresses or cookies,
  shown to instance admins in Admin → Analytics
  ([visitor analytics](observability.md#visitor-analytics)).
- **Structured workflow events:** the run page follows steps from
  `run_events.data`, not from event text
  ([what is live](database-and-events.md#what-is-live-in-the-web-app)).

## Gaps, most important first

1. **Measured, first version: the core bet.** `pnpm eval:generation`
   ([generation quality check](generation-check.md)) ran 8 cases on
   2026-11-09 and all 8 passed, once each. Next: several runs per case
   for a pass rate, and harder cases.
2. **Done 2026-11-09: the generator's brief** is built per run from
   its tools (`step_abilities` in
   `packages/runtime/src/run/planning.ts`): Code Mode, `classify`, and
   the shell with its network and, since 2026-11-26, each image a
   sandbox can start from with what a probe found in it. Tested: a
   generated workflow fetched npm metadata through the gateway, wrote
   a report file in the sandbox and returned it.
3. **Runs cannot move between worker machines.** Durable run state is
   a SQLite file on the worker's disk (`data/runs/<id>.sqlite`). If a
   run's lease expires and a worker on another machine claims it, that
   worker does not have the run's history. It is also not held to its
   tenant the way Postgres rows are by row-level security.
4. **Audit log (2026-11-23); no telemetry.** People's changes and
   sign-ins, runs from schedules and scripts, operator scripts,
   sandbox lifecycle, shell commands and service calls are recorded
   and shown in Admin → Audit (with paging) and on a run's page, and
   sandbox time per run comes from it. Run traces, prices and cost per
   step were added the same day. Not yet: factory conversations,
   idempotency keys for external actions, the Pi version per run and
   trace retention
   ([audit log, costs, run traces and analytics](observability.md)).
5. **Done 2026-11-09: starting runs from the web app.** The `/new`
   page describes the work and calls `queue_run` in
   `apps/web/src/lib/runs.remote.ts`. Generation that cannot proceed
   reports the generator's reason instead of "No workflow was
   defined".
6. **Not started:**
   - replaying equipment as a program with no model in the loop (the
     first version only hands the procedure to the next run);
   - triggers on incoming work, verification, and the improvement loop
     that proposes changes to a definition from low scores and
     workarounds: scoring and versions (to review and undo a change)
     now exist, but nothing proposes changes yet;
   - instance model connections shared with tenants (for the cloud
     offering), and tenants bringing their own sandbox host;
   - [live previews](sandboxes.md#live-previews-planned) of dev
     servers agents run inside a run's sandbox, so users can inspect
     and give feedback (a saved project can be started on its own:
     [projects](projects.md#seeing-a-project-running));
   - credits and billing.
7. **Little automated testing of the backend.** Row-level security,
   the worker, capabilities, sandboxes, schedules and the usage and
   overview queries were tested by hand; `pnpm test` runs no database,
   worker or sandbox tests.
8. **The web app and worker stop when the database restarts.** A
   dropped connection ends both processes instead of reconnecting. Not
   a concern until something is deployed.

## Suggested order

1. Gap 3, before running more than one worker machine.
2. Gaps 4 and 7.
3. Gap 6, once workflows finish reliably.
