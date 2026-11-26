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

| Record            | Question it answers                          | Store                  | State   |
| ----------------- | -------------------------------------------- | ---------------------- | ------- |
| Audit log         | Who or what did something, to what, when?    | Postgres, append-only  | Built   |
| Usage             | What did this run spend on models?           | Postgres               | Built   |
| Run trace         | What did this run actually do, turn by turn? | Postgres (`run_spans`) | Built   |
| Scores            | Did this run do what it should have?         | Postgres               | Built   |
| Visitor analytics | Who visits the site, and from where?         | Postgres               | Built   |
| Telemetry         | Is the system healthy?                       | OpenTelemetry          | Planned |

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

| Action                                                                        | Source | Recorded from                    |
| ----------------------------------------------------------------------------- | ------ | -------------------------------- |
| `connection.saved`, `connection.removed`                                      | user   | Web app                          |
| `connection.saved`                                                            | system | `pnpm connect`                   |
| `member.added`, `member.role_changed`, `member.removed`                       | user   | Web app                          |
| `member.added`                                                                | system | `pnpm add-user`                  |
| `role.permission_changed`, `role.permissions_reset`                           | user   | Web app                          |
| `instance.settings_changed`                                                   | user   | Web app                          |
| `instance.sandbox_key_saved`, `instance.sandbox_key_removed`                  | user   | Web app                          |
| `instance.prices_changed`                                                     | user   | Web app                          |
| `run.queued`, `run.cancelled`, `run.answered`, `run.archived`, `run.restored` | user   | Web app                          |
| `run.queued`                                                                  | system | Worker, for a schedule           |
| `run.queued`, `run.cancelled`, `run.answered`                                 | system | `pnpm enqueue`, the eval scripts |
| `agent.saved`, `agent.equipment_discarded`                                    | user   | Web app                          |
| `workflow.saved`                                                              | user   | Web app                          |
| `schedule.saved`, `schedule.deleted`                                          | user   | Web app                          |
| `factory.saved`, `factory.member_changed`                                     | user   | Web app                          |
| `factory.preset_saved`, `factory.preset_reset`                                | user   | Web app                          |
| `factory.starter_created`, `factory.starter_updated`                          | user   | Web app                          |
| `factory.starter_deleted`                                                     | user   | Web app                          |
| `models.allowed_changed`                                                      | user   | Web app                          |
| `score.saved`, `score.backfill_queued`                                        | user   | Web app                          |
| `session.signed_in`, `session.signed_out`, `session.sign_in_failed`           | user   | Web app                          |
| `sandbox.created`, `sandbox.started`, `sandbox.stopped`, `sandbox.deleted`    | system | Worker                           |
| `shell.ran`                                                                   | agent  | Worker                           |
| `service.called`, `mcp.called`                                                | agent  | Worker                           |

- **Sandbox events** carry the adapter, image, CPUs, memory and
  network, and link the sandbox and its run. Both adapters report them
  (`on_change` in `packages/connections/src/sandbox/types.ts`), so
  they are the same on a Docker host, on Daytona and on any adapter
  added later. A sandbox the sweep removes is recorded too.
- **`shell.ran`** carries the command (first 500 characters), its exit
  code and how long it took.
- **`service.called`** carries the connection, its adapter and service
  (such as `tavily`), the method and path without its query string,
  the HTTP status and how long it took. **`mcp.called`** carries the
  tool's name.
- **Run again** in the web app (`audit_rerun` in
  `apps/web/src/lib/server/audit.ts`) is a `run.queued` event about
  the new run with `data.from` = `rerun`, the run it repeats in
  `data.rerun_of` and that run's status then in `data.rerun_status`;
  it also links the repeated run. Before 2026-11-24 Run again recorded
  nothing.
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

- **Admin → Audit** shows the tenant's events in the same paged table
  the runs page uses ([lists](ui.md#lists)): search, sorting, and
  filters by who and kind, all done in the database
  (`list_audit_events_page`), so they cover the whole log. A row's
  menu shows only the events touching one thing it names (from the
  whole log), and copies an event's details. Needs the `view:audit`
  permission. Instance admins also see the instance's events there.
  Seen working with real runs on 2026-11-23.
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

- What an edited agent, workflow or factory contained before and
  after: the audit log says that it was saved. The content is kept as
  [versions](definition-versions.md), which also restore it.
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

Built 2026-11-23. What one run, one step, one agent, one workflow or
one factory cost, in three parts:

| Part          | Where the number comes from                                                                                                      |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Model calls   | Per run: `run_usage`, the authoritative total. Per step, agent, workflow, factory and day: the turns' `cost_usd` in `run_spans`. |
| Sandbox time  | `sandbox.*` audit events: seconds running, with the CPUs and memory on the event, times the adapter's prices.                    |
| Service calls | `service.called` audit events per service (`data.service`, else the adapter), times the service's price per call.                |

- **Prices:** `instance_prices`, set by instance admins in Admin →
  Sandboxes
  (`apps/web/src/lib/components/admin/price-settings.svelte`) and
  written only through `set_instance_prices` (SECURITY DEFINER). Per
  sandbox adapter: US dollars per CPU-second and per GiB-second. Per
  service: US dollars per call. Each save is an
  `instance.prices_changed` audit event.
- **Size when none was recorded:** `sandbox_default_size` in
  `packages/domain/src/observability.ts`: Daytona 1 CPU and 1 GiB
  (Daytona's documented default, not checked against a bill); none for
  a Docker host, whose sandboxes without limits may use the whole
  host, so that time has no price.
- **No price, no figure:** a part with usage and no price is shown as
  seconds or calls with "no price set", left out of the total, and the
  total is marked incomplete (`cost_parts` in
  `packages/rules/src/costs.ts`).
- **Where it shows:** the run page's Trace tab ("Cost of this run":
  the three parts, calls per service, per step, per model),
  Observability → Costs, and the typical cost in the
  [metrics per piece of work](#metrics-per-piece-of-work).
- **The run page prices now; everything else is as priced then.** The
  run page works its cost out from the current price list each time.
  Costs and the metrics read `run_totals`, where each run's cost was
  stored when it ended.
- **The Costs table** (rebuilt 2026-11-26 on `run_totals`; before it
  was three tables added up from spans and audit events on every
  load):
  `apps/web/src/lib/components/observability/costs-view.svelte`, on
  the shared [data table](ui.md#lists). One row per workflow, factory
  and agent: name, type, **Work** (its pieces of work), **Typical
  cost** (the median cost of an ended piece of work) and the total. It
  starts filtered to workflows and factories; clearing the filter
  shows agents. A row opens
  (`apps/web/src/lib/components/observability/costs/detail.svelte`,
  read when opened by `get_cost_detail`) to where its money went
  (model, sandbox, services, tokens), a factory's [rooms](#rooms), its
  model spend per agent (workflows and factories) and its latest 20
  pieces of work (`cost_work_limit`), newest first. A run links to its
  trace; a factory request links to its room.
- **What a row counts** (`get_cost_rows` in
  `packages/core/src/cost-rollups.ts`, `read_cost_rows` in
  `packages/db/src/totals/costs.ts`): a workflow's row is its runs. A
  factory's row is its requests, so its typical cost is per request,
  not per member turn. An agent's row is its model spend in every run
  it took part in (`run_agent_totals`: the step's agent in
  `runs.workflow`, else the factory member in `factory_turns`, else
  `runs.agent_id`), with sandbox time and service calls only for a run
  that had that one agent.
- **Counted twice across rows:** an agent's spend is also in the row
  of the workflow or factory it worked in, so the table's rows do not
  add up to the range's total. The total tiles are counted once.
- **A part with no price** is left out of the money. Where none of it
  was priced the part shows its amount with "no price set"; where only
  some was, the money is marked `*`.
- **Turns against `run_usage`:** the run page says so when the turns
  add up to a model cost more than 1% away from `run_usage`.
- These records are what [credits](hosting-plan.md#credits) would be
  charged from.

Not built: prices per tenant and a default size for Docker hosts. A
new price list changes the cost of runs that end after it, not of runs
already ended (see `run_totals` below).

## Metrics per piece of work

Built 2026-11-26. Five metrics with one definition each, shown the
same way for the tenant and for each workflow, agent and factory, with
the change from the period before. They come from three talks on
running agents as a factory (in the sibling `../transcripts/`: Warp's
`the-2026-software-factory-infra-stack`, Tessl's
`harness-engineering-the-loops-that-make-agents-trustworthy-dru-knox-tessl`
and IndyDevDan's `my-super-simple-software-factory`), which agree that
cost is read per unit of outcome, over time, beside quality and human
effort, never on its own.

### A piece of work

| Where             | A piece of work is                                                                                   |
| ----------------- | ---------------------------------------------------------------------------------------------------- |
| A workflow        | One run.                                                                                             |
| An agent          | One run of its own, or one turn it took as a factory member. Its steps inside workflows are not its. |
| A factory, a room | One request: a person's message and every member turn it set off (`factory_turns.wave_id`).          |
| The tenant        | Each of the above once: a request's turns are one piece of work, any other run is one.               |

A factory is a saved team with its rooms; a room (`factory_threads`)
is one conversation that can go on indefinitely; a turn is one member
answering one message, stored as one run. The request is the only
level with a start and an end, so it is the unit; rooms and factories
add their requests up. A run that writes a factory's team from its
brief is a piece of that factory's work with no room.

### The five

Over the pieces of work that **began** in the period (`WorkMetrics` in
`packages/domain/src/work-metrics.ts`):

| Metric               | Definition                                                                                                                                                                 |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Finished             | How many have ended: done, failed or stopped. A request has ended when every turn of it has.                                                                               |
| Succeeded            | The share of the ended that are done; for a request, every turn done. Beside it, the judge's pass rate over the verdicts on their runs (`run_scores`).                     |
| Typical cost         | The median cost of an ended piece of work: model, sandbox and services, as priced when each run ended. "High" is the 90th percentile.                                      |
| Typical time working | The median of time in model turns and top-level tool calls, added up. Not elapsed time: waiting for a person is not counted, and a request's turns running at once add up. |
| Stepped in           | [Interventions](#interventions) on the ended work, divided by how many ended.                                                                                              |

- **Change from the period before:** the same figures over the equal
  period before the range (the 7 days before the last 7). Shown as a
  share of what the figure was, and for Succeeded in points
  (`work_figures` in `packages/rules/src/work-metrics.ts`). Coloured
  good or bad by direction, except Finished, which is neither.
- **No change is shown** unless both periods ended at least 5 pieces
  of work (`metric_change_minimum`): with fewer, one odd run moves
  every figure. The strip says so.
- **Read them as a change from your own baseline**, not against a
  target: Tessl's point (07:54 in that transcript). A typical cost
  that jumps usually means something broke.
- **Medians, not averages:** one runaway run does not move the typical
  figure; it shows in "high".
- **Where they show**
  (`apps/web/src/lib/components/metrics/work-metrics.svelte`):
  Observability → Overview for the tenant, over the chosen range; and
  each workflow's, agent's and factory's own page, over the last 30
  days.
- **Not built:** replaying the same work under another model or
  configuration (the comparison below only splits runs that already
  happened), and a trend line over more than two periods.

### Comparing by version, model and task

Added 2026-11-26. Under the five metrics on a workflow's, agent's and
factory's page, the same metrics split one of three ways
(`apps/web/src/lib/components/metrics/work-breakdown.svelte`,
`read_work_breakdown` in `packages/db/src/totals/breakdown.ts`):

| Compare by | A row is                                                                                                                                                                                                                                         |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Version    | The saved version (`definition_versions`) of that workflow, agent or factory when the work began: a request's when it was sent, a run's when queued. An edit shows as a new row, so the rows before and after it can be read against each other. |
| Model      | The model the run was given (`runs.model_id`). A request whose turns ran on different models is "More than one model".                                                                                                                           |
| Task       | The same thing asked again: the request's message, or the run's instructions, matched with case and spacing evened out. The most asked first.                                                                                                    |

- **Each row** shows finished, succeeded, typical and high cost,
  typical time working, stepped in per piece of work and the total,
  with when its first and latest work began. At most 20 rows
  (`work_group_limit`).
- **"Before the first saved version":** work from before versions were
  kept (2026-11-24), and a run that created the workflow it then ran,
  which began before that workflow's first version was saved.
- **A version is of the one definition.** A workflow's version does
  not change when one of its agents is edited; that edit is a new
  version of the agent, on the agent's page.
- **Task matches text, not meaning.** The same task worded differently
  is a different row.
- **No changes or judge figures per row**, and no minimum count: a row
  with one run says so in its Finished column.
- **Stored on each run:** `run_totals.model_id`, `workflow_version`,
  `agent_version`, `factory_version`, `task_key` and `task_title`,
  written with the run's totals.

### More of the same

Under the tiles of a workflow, agent or factory, one line gives what
100 and 1,000 more pieces of work would cost at the **average** cost
of those that ended in the period (`cost_mean`). The average, not the
typical cost, because the dear runs are part of what more of the same
costs. It is the period's past cost multiplied, not a forecast: it
knows nothing of a price change or an edit since. Not shown for the
tenant, whose work is too mixed for one average to mean anything.

### Rooms

A factory's page and its row in Costs list its rooms
(`apps/web/src/lib/components/metrics/rooms-table.svelte`,
`read_room_metrics` in `packages/db/src/totals/metrics.ts`): per room,
the requests ended, the share done, typical and high cost, the median
member turns a request set off, typical time working, times a person
stepped in and the total. Sorting by typical cost or turns shows the
room whose requests cost most. Rooms doing different work differ for
good reasons, so a high figure is where to look, not proof of waste.
Rooms with no request in the period are left out.

### `run_totals`

One row per run with what it came to, so no page adds up spans and
audit events to show these (`packages/db/sql/001_schema.sql`):

- **What is in it:** the piece of work it belongs to (`work_id`,
  `work_started_at`), its workflow, agent, factory and room, what it
  is compared across (model, versions, task), its status, turns,
  tokens, time working, the three cost parts with the sandbox seconds
  and service calls behind them, and interventions. `run_agent_totals`
  holds the model spend per agent within a run.
- **Who writes it** (`packages/runtime/src/totals.ts`): the worker,
  when a run pauses for input and when it ends, from the same sources
  as the run page (`read_run_totals_source` in
  `packages/db/src/totals/write.ts`). A worker also sweeps once a
  minute for runs with no row, a changed status, or a row that is not
  final (`runs_needing_totals`), which covers runs stopped from the
  web app, runs whose worker died, and runs from before the table
  existed.
- **Priced once.** A row becomes final when its run has ended and its
  sandbox has stopped (or an hour after it ended, whatever the sandbox
  events say). From then its costs are not worked out again, so a new
  price list does not change past work; only its interventions are
  updated, since a rerun after a failure is counted on the run that
  failed.
- **Runs from before 2026-11-26** were written by the first sweep, at
  the prices set on that day.
- **Usage with no price when the run ended stays unpriced.** To price
  such runs after setting the price, delete their rows as the database
  owner (`DELETE FROM run_totals WHERE service_cost IS NULL`); the
  next sweep writes them again at the current prices.
- **Read with plain aggregates:** `percentile_cont`, `FILTER` and
  `GROUP BY` over indexed rows (`packages/db/src/totals/metrics.ts`,
  `costs.ts`). No extension is used.
- **Tested:** `packages/db/src/spans.postgres.test.ts` (the sources,
  writing, the sweep's list, the metrics per scope and tenant, the
  comparison by version, model and task, the cost rows and a row's
  detail, against a real Postgres),
  `packages/runtime/src/totals.test.ts` (totals, when a row is final,
  reruns, the sweep), `packages/rules/src/work-metrics.test.ts` (rates
  and changes), `packages/core/src/work-metrics.test.ts`, the tenant
  isolation check (`pnpm db:rls-check`) and browser component tests of
  the five tiles, the comparison and the Costs table. Seen in a
  browser against the local database on 2026-11-26.

## Interventions

Built 2026-11-24. How many times a person had to step in on a run,
counted from the audit log (`interventions` in
`packages/db/src/interventions.ts`). Only events a signed-in person
caused (`source = 'user'`) count:

| Part      | Events counted                                                                                                                     |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `answers` | `run.answered` about the run: one per question answered, including creation's `request_details` and continuing after a setup stop. |
| `stops`   | `run.cancelled` about the run.                                                                                                     |
| `reruns`  | `run.queued` for a new run with `data.rerun_of` = this run and `data.rerun_status` = `failed`. Counts for the run that failed.     |

A run's interventions are the three added up.

- **Not counted:** starting, archiving or restoring a run; Run again
  on a run that did not fail; anything a script, an eval or a schedule
  did (`source = 'system'`); editing the agent or workflow afterwards;
  messages in a factory room.
- **`runs.resumes` is not used:** it also counts answers given by
  scripts, and says nothing of who answered.
- **Limits:** the audit log exists since 2026-11-23 and reruns are
  recorded since 2026-11-24, so earlier runs show none. An event that
  could not be written (reported on the console) is not counted. A
  failed run started again from an agent's or workflow's own page, or
  described again in `/new`, is not linked to the run that failed.
- **Where it shows:** the run page's Details card ("Stepped in", with
  the parts) and the "Stepped in" metric per piece of work
  ([metrics per piece of work](#metrics-per-piece-of-work)), also per
  room of a factory.
- **Stored per run** in `run_totals.interventions` when the run's
  totals are written, and updated afterwards when a failed run is run
  again.
- **Tested:** `packages/db/src/interventions.postgres.test.ts` (people
  only, per tenant, reruns only after a failure), and with the
  metrics.

## Run traces

Built 2026-11-23. A run can report success while its setup is broken;
its trace shows each model turn and tool call, how long each took and
what failed.

### What is stored

`run_spans`: one row per model turn and per tool call, per tenant with
row-level security. The worker reads them from the run's durable
conversations (`read_spans`, `spans_of` in
`packages/runtime/src/spans.ts`) and writes them (`save_run_spans` in
`packages/db/src/spans.ts`).

- **When:** a conversation taking turns (generation, a step, or a run
  without a workflow) every 2 seconds while it runs, when its spans
  changed (`run_trace` in `packages/runtime/src/run/trace.ts`); a
  step's conversation once its turns end (the `spans` hook in
  `packages/runtime/src/workflow/step-phase.ts`); and all the run's
  conversations whenever usage is saved: when it finishes, fails, is
  stopped or waits for input. A turn or tool call is written once it
  has ended, not while it is in progress.
- **Told to the page:** each write notifies the `run_spans` channel
  with the run's ID; the run's event stream
  (`apps/web/src/routes/(app)/runs/[id]/events/+server.ts`) passes it
  on as an empty `run-trace` event.
- **Written once:** keyed on run, conversation and span
  (`turn:<entry>:<message>`, `tool:<call id>`,
  `nested:<parent call id>:<call id>`), so writing again after a
  resume or restart replaces rows. A row keeps its step when the run's
  end writes it again without one.
- **Which step:** `step_resume` (the run segment) and `step_position`.
  `conversation_kind` is `generation`, `step`, `factory_turn` (a
  factory member's step), `run` (a run without a workflow) or `other`.
- **Columns** follow my-pi's pi-observability derived event columns:
  `turn_index`, `tool_call_id`, `tool_name`, `parent_tool_call_id`,
  `is_error`, `error_text`, `exit_code`, `duration_ms`, `stop_reason`,
  token counts and `cost_usd`, plus `model` and `response_model`.
- **Durations:** a turn's `durationMs`; a tool call's `durationMs`,
  else from the end of its turn to its result. Calls a tool made
  (nested calls, such as the shell from Code Mode) have a duration but
  no start: they are laid out one after another from the start of the
  call that made them, and the drawer says so.
- **Redaction and size** (`packages/runtime/src/redact.ts`, ported
  from my-pi's `src/redact.ts` and its summary limits): values of keys
  like api key, authorization, bearer, client secret, cookie,
  password, secret and token (not token counts) become `[REDACTED]`,
  as do JWT-shaped strings and provider keys. Werker adds a credential
  after its label in text (`Authorization: Bearer x`, `api_key=x`).
  Limits: 500 characters per string, 4,000 for a prompt, 2,000 for a
  tool input's value (a command, a Code Mode script), 16,000 for an
  assistant's visible text and a failure's output. Thinking is never
  stored.

### What is shown

Ported from my-pi's pi-observability package
(`packages/pi-observability/src/web/src/lib`); a session there is a
run here. Components are in
`apps/web/src/lib/components/observability/`; the trace shapes are
built from stored rows by `packages/rules/src/trace.ts`.

- **Run page → Trace** (`run-trace.svelte`, needs `view:run`): tiles
  (cost, tokens, turns, tool calls, model time, tool time), where each
  turn's time went, and the Trace, Turns, Tools and Context tabs, with
  "Failures only", "Next failure" and the span drawer. Each step is
  one collapsible run in the trace. `?tab=trace&span=<id>` opens a
  span. While the Trace tab is open the trace is read again on each
  `run-trace` event and when the run stops (`refresh_trace` in
  `run-view.svelte`). Seen working with a real run on 2026-11-24.
- **Observability** (`/observability`, needs `view:run`): Overview
  (tiles with model latency p50 and p95, cost and turns per day,
  slowest tools, recent runs), Runs (search, workflow or agent
  filter), Tools (tiles, recent failures that open the failing span,
  slowest tools, a table of calls, errors, p50, p95, max and total
  time) and Costs (Werker only, above). Ranges: 24 hours, 7, 30 or 90
  days, in the viewer's time zone.
- Admin → Usage is unchanged.

### Differences from my-pi

- Data comes from `run_spans` for the signed-in tenant through remote
  functions (`apps/web/src/lib/observability.remote.ts` →
  `packages/core` → `packages/db`), not a local server and SQLite.
- Left out, because Werker cannot feed them truthfully: the Events tab
  and event drawer and the span drawer's Events section (Werker stores
  spans, not lifecycle events; the run's events are on the Activity
  tab), the context usage meter, the system prompt and working
  directory on the Context tab, progress-update counts, and live
  per-event streaming.
- Ranges are 24 hours, 7, 30 and 90 days, not 24 hours, 7 days, 14
  days and all retained.
- A turn's tool time adds up top-level calls only; my-pi also adds the
  nested calls inside them. Tool counts include nested calls in both.
- A turn ends when its last tool call ends; there is no turn end
  event.
- The span drawer shows a tool's stored output; Tools tab rows open
  their span.
- Loading uses the app's await boundaries, not skeletons. Copy is in
  `observability_copy` in `apps/web/src/lib/messaging.ts`.

### Tested

- Extraction against a hand-built conversation
  (`packages/runtime/src/spans.test.ts`), redaction
  (`redact.test.ts`), trace building and per-step totals
  (`packages/rules/src/trace.test.ts`, `spans.test.ts`), rate maths
  (`costs.test.ts`), roll-ups per agent, workflow and factory
  (`packages/core/src/observability.test.ts`), and the queries on a
  throwaway Postgres (`packages/db/src/spans.postgres.test.ts`: per
  tenant, written once, percentiles, failures with their span, sandbox
  size from audit events, prices only through the function).
- Seen in a browser on 2026-11-23 with fixture rows in a throwaway
  database: the run page's Trace tab, a failure's drawer opened from
  its link, Observability Overview, Tools and Costs, and saving prices
  (recorded as `instance.prices_changed`).
- **Not seen:** a trace the worker wrote from a real run. Real run
  files were not read, so whether Werker's own tools (Code Mode,
  `finish_step`, the shell inside Code Mode) set `durationMs`, and
  what Code Mode results carry in `details`, is not confirmed; the
  fallbacks above cover a missing `durationMs`.

### Not built

Searching traces for an error beyond the recent-failures list, signals
for the [improvement loop](agents-workflows-factories.md) (repeated
calls, success after errors), exit codes of shell commands run inside
Code Mode (they are on `shell.ran` audit events, not the nested span),
and trace retention.

## Scores

Built 2026-11-24. A judge (`classify@1`) answers each of a tenant's
questions about a sample of its finished runs, pass or fail with one
of eight fixed reasons, and Observability → Scores shows each
question's pass rate and failing runs; a run's page shows its
verdicts. Judging cost is kept on the verdict, apart from the run's
cost. [Scores](scores.md) has what the judge sees, the limits and what
is not built (no automatic proposals, no replay).

## Visitor analytics

Built 2026-11-23, not yet seen on a hosted instance. How people use
the app and the public site: page views, pages, referring sites,
devices and browsers. Shown to instance admins in Admin → Analytics.

The public site (`apps/site`) is static files on another origin, so it
records nothing itself. Each page it shows posts its path and referrer
to the app's `POST /api/visit` (`apps/site/src/lib/visit.ts`,
`apps/web/src/routes/api/visit/+server.ts`), which records a
signed-out page view in the same table, under the same rules as below
(`apps/web/src/lib/server/site-visits.ts`). The endpoint exists only
when `WERKER_SITE_ORIGIN` is set, and answers only that origin. The
`Origin` header is all that is checked, so a script can post made-up
views; the path must be a plain pathname of at most 300 characters.
Added 2026-11-26; unit tested, not yet run between two deployed
origins.

### What is recorded

The server hook (`apps/web/src/hooks.server.ts`) calls `record_visit`
in `apps/web/src/lib/server/page-views.ts` after the response is made,
without awaiting it; a failure is only logged
(`page view was not recorded: …`). A request is recorded only when all
of these hold (`should_record`, `classify_user_agent`):

- `GET`, answered 2xx or 404 with `text/html`.
- Loaded as a document: `Sec-Fetch-Dest` is `document` (or absent) and
  `Sec-Fetch-Mode` is `navigate` (or absent).
- Not `/api/…`, `/_app/…` (SvelteKit files and remote functions),
  `…/__data.json`, `/.well-known/…`, or a file such as `/favicon.ico`.
- Not a prefetch or prerender (`Sec-Purpose`, `Purpose`, `X-Purpose`,
  `X-Moz`).
- No `DNT: 1` or `Sec-GPC: 1` header.
- The user agent starts with `Mozilla/` and does not match the bot
  pattern (crawlers, link previews, uptime checks, headless browsers,
  `curl` and other scripts).

Navigation inside the app after the first page load happens in the
browser and fetches data, not a document, so it is **not** a page
view. Page views count full page loads only.

### What is stored

One row in `page_views` per page view
(`packages/db/sql/001_schema.sql`):

| Column          | What                                                                                                        |
| --------------- | ----------------------------------------------------------------------------------------------------------- |
| `at`            | When.                                                                                                       |
| `path`          | The route with groups removed (`/runs/[id]`, so no IDs); the pathname for a 404. Never a query string.      |
| `referrer_host` | The referring site's host without `www.`; null for none or the same site. Never the full URL.               |
| `signed_in`     | Whether the visitor was signed in.                                                                          |
| `tenant_id`     | The signed-in visitor's active tenant; null when signed out.                                                |
| `device`        | `desktop`, `mobile`, `tablet` or `other`, from the user agent.                                              |
| `browser`       | Browser family (`Chrome`, `Edge`, `Firefox`, `Safari`, `Opera`, `Samsung Internet`, `Other`).               |
| `country`       | Two-letter code from the header named by `WERKER_COUNTRY_HEADER` (such as `cf-ipcountry`); null when unset. |
| `visitor_day`   | sha256 of the day's salt, the IP address and the user agent.                                                |

Not stored: the IP address, the raw user agent, query strings, full
referrer URLs, or any cookie. No cookie is set for analytics.

**Unique visitors.** `page_view_salt` holds one row: a random salt and
its UTC day. The first call of `page_view_salt()` on a new UTC day
overwrites it, so every web process uses the same salt that day and
the previous day's salt is gone. The web app hashes salt + IP + user
agent (`visitor_hash`). The same visitor counts once a day; the next
day's hash differs and cannot be linked to it, and the hash cannot be
turned back into an IP without the salt. Visitor counts over 30 days
are therefore visitor-days, and a visitor whose day in the viewer's
time zone spans two UTC days counts twice.

**Country.** Taken only from the header `WERKER_COUNTRY_HEADER` names
(`apps/web/src/env.ts`). Set it only when a trusted proxy (such as
Cloudflare, `cf-ipcountry`) sets that header and strips it from
clients; otherwise anyone could send it. `XX` and `T1` are dropped.

**Access.** `page_views` and `page_view_salt` belong to the instance,
not a tenant. The app role has no grant on either table; it writes and
reads only through `record_page_view`, `page_view_salt`,
`page_view_overview` and `delete_old_page_views` (SECURITY DEFINER).
`page_view_overview` returns totals only, and the web app calls it
only for instance admins (`get_analytics` in
`apps/web/src/lib/admin.remote.ts`, `require_instance_admin`).

**Retention.** Every worker deletes page views older than 400 days
every 6 hours (`prune_page_views` in
`packages/runtime/src/worker.ts`).

### What is shown

Admin → Analytics
(`apps/web/src/lib/components/admin/analytics-panel.svelte`), instance
admins only, last 30 days with days in the viewer's time zone: page
views, average visitors a day, signed-in share and share from other
sites; page views and visitors per day; and tables of top pages,
referrers, devices, browsers, signed in or not, and countries (top 100
of each).

### Tested

- `apps/web/src/lib/server/page-views.test.ts`: user agent
  classification and bots, which requests are recorded (methods,
  statuses, paths, fetch metadata, prefetch, DNT and GPC), referrer
  host, route path, visitor hash, country header.
- `packages/db/src/page-views.postgres.test.ts` (against a disposable
  Postgres, `WERKER_CONNECTIONS_PG_TEST=1`, port from
  `WERKER_PG_TEST_PORT`): salt rotation, the app role cannot read or
  delete rows, the overview's counts, the 30-day window and the
  retention delete.
- By hand on 2026-11-23 under `vite dev` against a throwaway database:
  curl page loads were recorded with route, referrer host, device,
  browser and country; a bot, a `DNT` request, a prefetch and an asset
  were not. Admin → Analytics showed the chart and tables.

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

Trace retention, where telemetry is sent, and which signals the
improvement loop uses first.
