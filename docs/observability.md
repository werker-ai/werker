---
title: Audit log, costs, run traces and analytics
aliases:
  [
    observability,
    audit log,
    audit events,
    metering,
    costs,
    telemetry,
    traces,
    analytics,
  ]
---

# Audit log, costs, run traces and analytics

What Werker records about what happened, and what it does not yet.
Each record answers a different question.

| Record            | Question it answers                          | Store                   | State             |
| ----------------- | -------------------------------------------- | ----------------------- | ----------------- |
| Audit log         | Who or what did something, to what, when?    | Postgres, append-only   | Built             |
| Usage             | What did this run spend on models?           | Postgres                | Built             |
| Run trace         | What did this run actually do, turn by turn? | Per-run durable storage | Stored, not shown |
| Visitor analytics | Who visits the site, and from where?         | Postgres                | Planned           |
| Telemetry         | Is the system healthy?                       | OpenTelemetry           | Planned           |

## Audit log

Built 2026-11-23. One append-only log of what people, Werker itself
and agents did. Everything that changes a tenant's setup, touches the
outside world or costs money is meant to go through it, so one place
answers "what happened to this, and who did it".

### Tables

- **`audit_events`:** one row per event. `action` (such as
  `sandbox.created`), `source` (`user`, `system` or `agent`), the
  person (`actor_user_id` and their email at the time, `actor_label`),
  `level`, a one-sentence `message`, and `data` for numbers and short
  facts such as a duration. Never a key or a request body.
- **`audit_event_entities`:** the things each event touched, one row
  each: a type (`run`, `sandbox`, `connection`, `member`, `role`,
  `instance`), an ID, a label, and whether it is what the event is
  about (`primary`) or `related`. This is what finds every event about
  one run or one connection.
- **Per tenant:** row-level security, like every tenant table.
- **Append-only:** the app's database role can insert and read events
  and cannot change or delete them.
- **Instance events** (changes to what the whole instance shares) have
  no tenant. They are written and read through two database functions
  (`record_instance_audit_event`, `list_instance_audit_events`) after
  the web app has checked the user is an instance admin.

The lists of actions and entity types are in
`packages/domain/src/audit.ts`. Database functions are in
`packages/db/src/audit.ts`.

### What is recorded

| Action                                                                     | Source | Recorded from                    |
| -------------------------------------------------------------------------- | ------ | -------------------------------- |
| `connection.saved`, `connection.removed`                                   | user   | Web app                          |
| `connection.saved`                                                         | system | `pnpm connect`                   |
| `member.added`, `member.role_changed`, `member.removed`                    | user   | Web app                          |
| `member.added`                                                             | system | `pnpm add-user`                  |
| `role.permission_changed`, `role.permissions_reset`                        | user   | Web app                          |
| `instance.settings_changed`                                                | user   | Web app                          |
| `instance.sandbox_key_saved`, `instance.sandbox_key_removed`               | user   | Web app                          |
| `run.queued`, `run.cancelled`, `run.answered`                              | user   | Web app                          |
| `run.queued`                                                               | system | Worker, for a schedule           |
| `run.queued`, `run.cancelled`, `run.answered`                              | system | `pnpm enqueue`, the eval scripts |
| `agent.saved`, `agent.equipment_discarded`                                 | user   | Web app                          |
| `workflow.saved`                                                           | user   | Web app                          |
| `schedule.saved`, `schedule.deleted`                                       | user   | Web app                          |
| `factory.saved`, `factory.member_changed`                                  | user   | Web app                          |
| `factory.preset_saved`, `factory.preset_reset`                             | user   | Web app                          |
| `models.allowed_changed`                                                   | user   | Web app                          |
| `session.signed_in`, `session.signed_out`, `session.sign_in_failed`        | user   | Web app                          |
| `sandbox.created`, `sandbox.started`, `sandbox.stopped`, `sandbox.deleted` | system | Worker                           |
| `shell.ran`                                                                | agent  | Worker                           |
| `service.called`, `mcp.called`                                             | agent  | Worker                           |

- **Sandbox events** carry the adapter, image, CPUs, memory and
  network, and link the sandbox and its run. Both adapters report them
  (`on_change` in `packages/connections/src/sandbox.ts`), so they are
  the same on a Docker host, on Daytona and on any adapter added
  later. A sandbox the sweep removes is recorded too.
- **`shell.ran`** carries the command (first 500 characters), its exit
  code and how long it took.
- **`service.called`** carries the connection, its adapter and service
  (such as `tavily`), the method and path without its query string,
  the HTTP status and how long it took. **`mcp.called`** carries the
  tool's name.
- **A run a schedule queued** (`run_due_schedules` in
  `packages/core/src/schedules.ts`) has `data.from` = `schedule` and
  the schedule's ID, and links the run, the schedule and its workflow
  or agent. A schedule that could not queue a run is not recorded
  here; the schedule keeps the error as before.
- **Scripts** record through `record_script_run` and
  `record_system_action` (`packages/core/src/audit.ts`), with the
  script's name in `data.script` (`enqueue`, `eval:generation`,
  `eval:factory`, `add-user`, `connect`). `queue_run`, `cancel_run`
  and `answer_run` do not record anything themselves, so a run the web
  app starts is recorded once, by the web app. A stop or answer is
  recorded only when it changed the run.
- **`pnpm add-user`** records only a membership it added: adding
  someone who is already a member records nothing. The password is
  never recorded. **`pnpm connect`** records the adapter, never the
  key.
- **Edits in the web app** carry the name the person typed where the
  remote function has one (agent, workflow and factory names); where
  it has only an ID (a schedule, discarding equipment, a factory's
  room settings) the label is the ID's first 8 characters. A
  schedule's event records when it runs and whether it is on; the
  factory room settings event records whether a custom prompt is set,
  never the prompt. Agents, workflows and factories cannot be deleted
  in the web app yet, so there is no `deleted` action for them.
- **Sign-ins** are recorded in the tenant that becomes active
  (`audit_sign_in` in `apps/web/src/lib/server/audit.ts`). A failed
  sign-in is a `warning` in the oldest tenant of the user with that
  email; an email no user has is not recorded, as there is no tenant
  to record it in. The password is never recorded. The automatic
  development sign-in is not recorded. Sign-out is recorded before the
  session ends.
- **A log that cannot be written is reported on the console**, not
  turned into a failed action or a failed run (`record_audit_event`).

Tested: unit tests for the schedule, script, web app and sign-in
events (with the database calls mocked). Against a throwaway Postgres
on 2026-11-23: `pnpm add-user` (twice for the same person, recorded
once), `pnpm connect`, `pnpm enqueue`, a due schedule queuing an
agent's run, and the lookup that finds a failed sign-in's tenant. Not
tested end to end: signing in and editing through a browser.

### Reading it

- **Admin → Audit** shows the tenant's newest 200 events in the same
  table the runs page uses: search, sorting, and filters by who, kind
  and run. A row's menu shows only the events touching one thing it
  names (from the whole log), and copies an event's details. Needs the
  `view:audit` permission. Instance admins also see the instance's
  events there. Seen working with real runs on 2026-11-23.
- **Show older** below the table loads the next 200 (`before`, an
  event ID, in `list_audit_events`) and adds them to the table, also
  when it shows only the events touching one thing. Search, sorting
  and filters cover every event loaded so far, not the whole log. The
  button is hidden once a page comes back short.
- **A run's page** has an Audit log section for people with
  `view:audit`: who started, stopped or answered the run, its sandbox
  events, its shell commands with exit code and duration, and its
  service calls. It loads only when opened, and has Refresh for a run
  still going. Same table and paging (`audit-pages.svelte` in
  `apps/web/src/lib/components/audit/`).
- Tested with browser component tests (paging, the run's table without
  the run column). Not looked at in a browser against a real database.
- **Sandbox time per run** comes from the sandbox events
  (`read_sandbox_time`): each stretch from created or started to the
  next stopped or deleted. Checked against a real Postgres: 60 seconds
  running, 100 stopped and 30 running gives 90 seconds.

### Not recorded yet

- External actions with an idempotency key, so a step run again after
  a restart does not repeat them. That was the original reason for the
  audit log and is still planned.
- Factory conversations: rooms opened, messages sent and the runs they
  start.
- The role and permission used on each event.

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

Not recorded: the spend of an attempt that crashed before its first
second was stored.

## The cost of a unit of work

Planned. Someone building a factory wants to know what one piece of
work cost: one run, one step of it, one agent over a month.

What a run costs has three parts:

| Part          | Recorded today                                | Missing to turn it into money       |
| ------------- | --------------------------------------------- | ----------------------------------- |
| Model calls   | Tokens and cost per run and model             | Nothing                             |
| Sandbox time  | Seconds per run, from the audit log           | The provider's rate per CPU and GiB |
| Service calls | Each call, with its service, in the audit log | The service's price per call        |

- **Rates:** a list of prices the operator sets (per sandbox adapter,
  per service). Cost is then time or calls times the rate. Not built.
- **Per step and per agent:** usage is per run. Splitting it by step
  and adding it up per agent, workflow and factory is not built.
- **One figure per run** on the run's page and in Admin → Usage, with
  the three parts. Not built.
- These records are what [credits](hosting-plan.md#credits) would be
  charged from.

## Run traces

A run can report success while its setup is broken: an agent works
around stale instructions or failing tools and still finishes. Finding
that needs the run's history, not only its result.

- **Already stored:**
  [Pi Durable](https://github.com/earendil-works/pi/tree/main/packages/durable)
  keeps each run's whole conversation (what went in, every model
  response, every tool call and result) and its usage in the run's own
  SQLite file on the worker's disk (`data/runs/<id>.sqlite`).
- **Not built:** showing it. A run's page shows steps and results, not
  the turns behind them.
- **Not built:** searching across runs. The history is one file per
  run, on one machine, outside Postgres and outside the tenant's
  row-level security.
- **Planned:** a trace view on the run's page read from the run's
  storage; then a searchable index of sessions per tenant, so "which
  runs hit this error" can be answered; then signals for the
  [improvement loop](agents-workflows-factories.md), such as failed
  tool calls, the same call repeated and success reached after errors.
- Keep traces long enough to evaluate them (retention not set).

## Visitor analytics

Planned, not built. How people use the site: visits, pages and where
they came from.

- **Where:** `apps/web/src/hooks.server.ts` sees every request and
  today only works out the signed-in user.
- **One row per page view:** time, path, the referrer's site, whether
  the visitor was signed in, and a coarse device class.
- **Left out:** requests under `/api` and remote function calls, and
  known bots.
- **Privacy:** no IP address and no cookie for visitors, so no consent
  banner is needed. Counting unique visitors without either is not
  decided.
- **Shown:** a page for instance admins with visits per day, top pages
  and top referrers.

## Telemetry

Planned.

- Pi Durable emits OpenTelemetry spans and metrics
  (`pi.durable.phase.duration`, `pi.durable.tasks.active`) and reports
  through `onReport`, including `task_parked` for a task that has
  crashed its process too many times.
- Record the Pi Durable version on every run, so failures can be
  matched to upgrades. Its API changes between releases.
- Watch for parked tasks and storage errors.
- Run Pi Durable's storage conformance suite before upgrading.

## Not decided

Trace retention, where telemetry is sent, which signals the
improvement loop uses first, and how unique visitors are counted.
