---
title: Agents, workflows and factories
aliases: [factory, software factory, workflow, agent model]
---

# Agents, workflows and factories

Agents, workflows, equipment, schedules and factories are built at
spike quality. Factories add saved teams, [rooms](factory-rooms.md)
where members talk to each other, and a decisions inbox; sandbox
execution inside a factory is still to be validated.

## Agent

One agent doing one job: a name, standing instructions for its role,
and a default task when run on its own (`agents` table, `Agent` in
`packages/domain/src/agents.ts`). Its tools come from the
[tool registry](capabilities.md); code it runs goes in a
[sandbox](sandboxes.md). Standalone agents use tenant-bound tools;
factory members can additionally restrict their allowed tools.

### Equipment

Equipment is how an agent learns: the procedure it worked out on a
run, given to its later runs so they do not work the job out again.

Built, first version:

- A step that finishes as done can report a `procedure` with
  `finish_step`: the commands, code and checks that worked, as
  markdown. For a step run by a saved agent, the worker saves it as
  that agent's equipment (`agent_equipment`, one active version per
  agent; older versions are kept as stale with why).
- The agent's next runs get the active procedure in their
  instructions, to follow when it fits and to correct when it does
  not. A corrected procedure replaces it.
- Editing the agent's role or task sets its equipment aside. The agent
  page shows the equipment and can discard it.

Not built: replaying a saved program with no model in the loop, which
is where the cost saving is. Today the agent still reasons on every
run, with the procedure in hand. One procedure per agent also assumes
an agent does one kind of job; a general agent reused for different
jobs carries the procedure of whichever job reported last.

## Workflow

Ordered steps; each step is a task done by one agent, and one agent
can serve several steps (`workflows` and `workflow_steps` tables).
Steps run in order and share their outputs. Steps are durable: an
interrupted workflow continues from its last completed step.

- **Creation:** `/new` takes a description and opens `/new/<run id>`,
  which follows creation until the work is saved, then opens the run
  (`apps/web/src/lib/components/creation/creation-view.svelte`). It
  shows what the generator thinks, says and looks at as `creation` run
  events (`packages/runtime/src/creation-feed.ts`). A run queued from
  `/new` is shaped first (`runs.shape`): the generator may ask one
  round of questions with `request_details`, each with a recommended
  answer (`runs.pause.questions`), and then stops with a brief
  (`propose_brief`, `runs.pause.shaping.brief`). Nothing is saved
  until the person approves the brief (`approve_brief`) or presses
  "just do it now" (`start_creation`); each answer starts creation
  again with what was asked and answered
  ([shaping](ui.md#shaping-on-new)). A run queued without shaping
  plans at once and asks only for what the work cannot be done
  without. A request that cannot be created fails with the generator's
  reason and nothing saved. `/runs/<id>` redirects to `/new/<id>`
  until the work is saved.
- **Not ready:** when the work needs something that is not set up (no
  sandbox, a service not connected), `define_workflow` saves nothing.
  The run waits as `needs_input` with those needs in
  `runs.pause.setup`, and `/new/<run id>` lists them with a way to set
  each up (connect a service there, or a link to Admin). Continuing
  starts creation again, so the plan uses what is connected by then.
- **Generation:** The generator chooses an agent for one coherent job,
  or a workflow when explicit stages, handoffs or verification help.
  Many tool calls do not by themselves need a workflow. Its
  `define_workflow` tool saves the chosen kind, name, agents and tasks
  (`packages/runtime/src/workflow/define-workflow.ts`). The worker
  saves an agent linked through `runs.agent_id`, or agents and a
  workflow linked through `runs.workflow_id`, then executes the work
  without a review gate.
- **Brief:** `define_workflow` keeps what done means and what was
  assumed (`WorkBrief` in `packages/domain/src/agents.ts`): from the
  approved brief, else as the generator gives them. They are saved in
  the plan (`runs.plan`, and `plan` on the workflow or agent the run
  created) and in the run's steps (`runs.workflow.brief`), and every
  step's instructions carry them with "do not ask for anything it
  already settles" (`brief_note` in
  `packages/runtime/src/workflow/step-brief.ts`). A later run of the
  saved workflow or agent gets them from its plan. A factory keeps
  them in `factories.brief` (`{ done, assumed }`), and the run that
  writes its team is given them after the description as "Done means"
  and "Assumed" lists (`packages/runtime/src/run/team.ts`); the team's
  generator is told to write the lead to them
  (`packages/runtime/src/workflow/team-brief.ts`).
- **Plan:** `define_workflow` also takes what the description asks of
  the platform (`PlanReport` in `packages/domain/src/agents.ts`):
  - `schedule`: work that repeats ("every morning") is saved as the
    schedule of the new agent or workflow, in the viewer's time zone
    (`runs.time_zone`, sent by `/new`), and is left out of the
    instructions. The work still runs once now.
  - `needs`: the [registry](registry.md) abilities the work depends
    on. `plan_readiness` (`packages/rules/src/plan.ts`) marks each
    ready or not, with what is missing.
  - `unsupported`: parts of the request that are planned registry
    entries, or `other`. The rest of the work is still defined.
  - The plan is saved on the run and on the workflow or agent it
    created (`plan` columns), and the run page shows it. A schedule is
    saved switched off while a need is not ready. Nothing stops the
    run.
  - Work that repeats and reuses a saved agent is saved as a one-step
    workflow: a schedule runs a saved agent's own task, which a reused
    agent keeps.
  - The generator thinks at a high reasoning level where its model
    can; steps run at the model's default.
- **Reusing agents:** the generator is shown the tenant's saved agents
  (name and the start of each role) and told to reuse one whose role
  fits. A factory's members are not offered. An agent it names that
  already exists is used as saved, not saved again, so repeated
  similar work runs under one agent and builds on its equipment.
- **Running:** each step runs in a child conversation whose
  instructions are its agent's. A run keeps a snapshot of the steps
  and agents in `runs.workflow`, so editing an agent changes later
  runs, not one in progress.
- **Running again:** `queue_run` with `workflow_id` or `agent_id`
  executes the saved definition with its current edits. Run pages and
  the runs list expose this as Run again, preserving the run's model;
  they do not send the original description back through generation.
- **Editing:** an agent's name, role and default task can be changed
  at `/agents/<id>`; steps are added, reordered and edited in the
  builder at `/workflows/<id>/builder`. An agent a step uses cannot be
  deleted.
- **History:** each saved change to an agent, workflow, factory or
  saved team is kept as a version, with who made it. The History
  button on its page shows what each version changed and restores an
  earlier one ([versions](definition-versions.md)).

## Step results

Each step ends by calling `finish_step`
(`packages/runtime/src/workflow/step-tools.ts`) with one of three
statuses:

- **done:** a markdown summary, plus paths of files under `/work` to
  show with the result. The worker saves `/work` as the next version
  of the run's [project](projects.md) and records each named file as a
  file of that version (`step_files`,
  `packages/runtime/src/files.ts`); nothing is copied twice. The next
  step gets the summary and the file paths. The run's result is the
  last step's summary.
- **needs_input:** a question only the person who asked can answer.
  The run stops as `needs_input` with where it stopped in
  `runs.pause`; its sandbox is kept. The answer (`answer_run`) queues
  it again, and that step starts over with the question and answer.
  Each resume is a new durable task (`runs.resumes` counts them).
- **failed:** why the task cannot be done; the run fails.

A step that answers in prose without calling `finish_step` is taken as
done, with its answer as the summary. Every report is kept in
`run_steps`.

### The agent's account

Not yet seen with a real model run. A done step can also give a short
account of its own work, for the person who has to trust the result
without reading the transcript. Three optional `finish_step` lists of
one-line statements (`StepAccount` in `packages/domain/src/runs.ts`):

- `checked`: what it verified and how (the evidence).
- `assumed`: what it took as true without checking.
- `worked_around`: what did not work and what it did instead: a failed
  tool, missing access, a substitution.

What is done with it:

- **Asked for** by the step prompt (`finishing` in
  `packages/runtime/src/workflow/step-brief.ts`), which says a
  reported workaround does not make the step less done.
- **Kept** only with `done`, as `run_steps.account` (jsonb; null when
  the step gave none). `step_account`
  (`packages/rules/src/account.ts`) trims lines, drops empty and
  repeated ones, and keeps at most 8 lines of 400 characters per list.
  The summary is unchanged, and the next step is not given the
  account.
- **Shown** on the run page under the result as "The agent's account"
  (Checked, Assumed, Worked around; all steps' lines together), and
  per step under Step results
  (`apps/web/src/lib/components/run/run-account.svelte`).
- **Workarounds stand out:** a run whose steps reported any has a "N
  worked around" badge beside its status on the run page and in the
  runs list. The count is read from `run_steps` with each run
  (`run_summary_columns` in `packages/db/src/run-reads.ts`), not
  stored on the run. The lists of runs on an agent's or workflow's own
  page do not show it.
- It is the agent's own report. Nothing checks it against the trace:
  an agent that hides a workaround is not caught.
- **Tested:** trimming and limits
  (`packages/rules/src/account.test.ts`), the tool's definition and
  report (`packages/runtime/src/workflow/step-tools.test.ts`), storage
  and the run's count on a throwaway Postgres
  (`packages/db/src/step-account.postgres.test.ts`), and the run
  page's section as a browser component test
  (`run-results.svelte.test.ts`). `pnpm eval:generation` was not run
  with the new prompt.

Generated and saved agent runs use the same durable step execution as
workflows: they can keep files and ask for input. Older raw
instruction runs retain their transcript-only execution path.

**Stop run** ends a queued, running or waiting execution as
`cancelled`. Workers abort its durable task and remove its sandbox; a
waiting run's cancellation wakes the cleanup sweep. Stored results,
files and the saved definition remain. Late completion or pause writes
cannot change a stopped run back to another status. **Edit** opens the
saved definition for future runs; it does not rewrite the snapshot of
an execution already in progress.

**Archive** hides a finished run (`done`, `failed` or `cancelled`)
from lists of runs: the runs page, where several can be archived at
once, the dashboard, the sidebar, and an agent's or workflow's own
runs. It sets `runs.archived_at` and deletes nothing, so the run's
results, files, spans and usage stay in the cost and observability
totals, and its link still opens it, where **Restore** puts it back. A
run still queued, running or waiting has to be stopped first.
Archiving a run does not change its agent, workflow or their
schedules: a schedule keeps queueing new runs. Both actions need
`delete:run` (owners and admins) and are recorded as `run.archived`
and `run.restored`. Runs cannot be deleted.

Results render as markdown from parsed nodes (`@mdsvex/parse`, the
parser of mdsvex 1.0) into components; no HTML from model output is
inserted: raw HTML, Svelte syntax and unknown directives show as their
source text (`apps/web/src/lib/markdown.ts`). The parser's dialect has
`*a*` as strong; Werker reads marks the CommonMark way models write
them, so `**a**` is strong and `*a*` emphasis. Setext headings,
indented code blocks and two-space line breaks are not read. Fenced
blocks become components: ` ```csv ` and ` ```tsv ` a table,
` ```chart ` a chart (JSON `{type, data, x, y, title}`), ` ```file `
one of the run's files. A leaf directive on its own line places a
registered component
(`apps/web/src/lib/components/markdown/markdown-directives.ts`); the
only one so far is `::file[report.csv]`, the same as a ` ```file `
block. The step prompt (`finishing` in
`packages/runtime/src/workflow/step-brief.ts`) tells agents to show a
kept file with `::file[<path>]`; `pnpm eval:rendering` checks what
they wrote ([generation check](generation-check.md)). Markdown is
parsed whole, not as it streams. mdsvex's parser now also parses PFM
(Penguin-Flavoured Markdown, mdsvex's own dialect) as a stream, which
could show an agent's answer as it is written: mdsvex's release notes
describe a paragraph line showing as it arrives in a stream (#1306)
and a list item held back until its list closes (#1314), and PR #1299
benchmarks a document streamed into a page a chunk at a time, as a
chat does with a model's answer (all read 2026-11-28 on
github.com/pngwn/MDsveX). Not checked: which `@mdsvex/parse` version
added streaming (Werker pins 1.0.0) and its streaming API. Links only
open web and mail addresses, and images are shown as links, so model
output cannot load URLs by itself. Files are served from
`/runs/<id>/files/<file_id>` as untrusted: HTML as plain text, no type
sniffing, and a sandboxing content security policy.

## Harness

Agents run on upstream Pi's libraries:
[Pi Durable](https://github.com/earendil-works/pi/tree/main/packages/durable)
(durable conversations, tasks, child tasks, a task graph and stored
sleeps), `pi-ai`, `pi-codemode` and `pi-mcp`. Each run's storage is
owned by the worker that claimed it from the
[queue](database-and-events.md).

Pi is a library here, not what users see. Werker's web UI shows runs:
Pi Durable's `watch()` streams each committed change to a conversation
(transcript, streamed partial answers, tool calls and their output,
usage), which the server forwards to the browser.

## Schedules

Built. A saved workflow or agent can run by itself every hour, day or
week at a set time in a time zone, with a chosen model (`schedules`
table; the Schedule card on its page).

- The next time is worked out in the database, in the schedule's time
  zone (`schedule_next`), so 09:00 stays 09:00 across clock changes.
- Every worker checks for due schedules every 30 seconds
  (`start_scheduler` in `packages/core/src/schedules.ts`).
  `claim_due_schedule()` claims one and moves it to its next time in
  the same statement, so two workers never queue the same occurrence.
- A scheduled run is queued like Run: the saved definition as it is at
  that time. A run that cannot be queued (its model is no longer
  offered, the workflow has no steps) is recorded on the schedule and
  shown on the card.
- A schedule missed while no worker was running fires once, then
  continues from now.

## Once per item

Built, not yet tried on a real model. A workflow's last step can run
once per item that the step before it lists: one job per open pull
request, for example, several at once.

- **In the builder:** a step's "Run once per item the step before
  lists" switch, with how many jobs may run at once (1 to 10, 3 by
  default). Saved as `workflow_steps.for_each`, and in the workflow's
  versions. It must be the last step and not the first
  (`workflow_step_problems` in
  `packages/rules/src/workflow-steps.ts`).
- **Listing:** the step before it is told it lists items (`prompt_for`
  in `packages/runtime/src/workflow/step-brief.ts`) and finishes done
  with `items`: each a key, a label and the input its job needs. At
  most 50, keys unique (`batch_item_problems` in
  `packages/rules/src/batch.ts`). For a pull request the key is
  `owner/repo#number@head-sha`, so a PR pushed to again gets a new
  job.
- **Queueing:** `finish_step` queues the jobs before it reports
  (`queue_batch` in `packages/db/src/batches.ts`): a `run_batches` row
  for the step, and per item a run of the same saved workflow, model
  and project, holding only the for_each step with its item added as
  untrusted data (`job_instructions`). `item_runs` keeps each key once
  per workflow, ever: an item listed again, by a replayed step or by
  tomorrow's scheduled run, gets no job. The step's summary says how
  many were queued and how many were run before. A run of a workflow
  that is not saved cannot queue jobs.
- **The listing run then ends:** it does not run the for_each step
  itself, and nothing waits for the jobs (`step_after` in
  `packages/rules/src/step-decide.ts`).
- **At once:** `claim_next_run` takes a batch's job only while fewer
  of that batch than its cap are running, on top of the tenant and
  host limits.
- **Each job** is an ordinary run: its own sandbox, started from the
  workflow's image (`run_sandbox_image`), and a fresh clone through
  the GitHub App connection with `github_git`
  ([sandboxes](sandboxes.md)). A job that cannot go on finishes
  `needs_input` and is listed in Decisions under its label and the
  workflow's name; answering it resumes that job.
- **The board:** the listing run's page shows its jobs under the
  result (`apps/web/src/lib/components/run/run-batch.svelte`): each
  item's status, its result or what it waits for, and a link to its
  run. Refresh reads them again.

Tested: rules and runtime unit tests, the builder and board
components, and a Postgres test of queueing, replay, one job per key
across runs, the cap in the claim and tenant isolation
(`packages/db/src/batches.postgres.test.ts`); `pnpm db:rls-check`
covers both tables.

Not built: steps after a for_each step, or a summary once every job
has finished; jobs that push, merge or comment; nested fan-out; a
generated workflow choosing for_each (it is set in the builder).

## Decide what comes next

Built, and tried once each way on a real run
([decision models](decision-models.md), phase 5). A step can end with
a yes/no question about its result, and the answer decides whether the
run goes on, skips the next step or stops as done.

- **In the builder:** a step's "Then decide what comes next" switch,
  with the question, what yes and what no mean, and an action for each
  (`step-decide-field.svelte`). Saved as `workflow_steps.decide`
  (`StepDecide` in `packages/domain/src/step-decide.ts`), and in the
  workflow's versions.
- **Where it can go** (`workflow_step_problems` in
  `packages/rules/src/workflow-steps.ts`): not on the last step, and
  not on a for_each step. On the step before a for_each step it can
  only go on or stop.
- **Asking:** once the step is done, the tenant's classify@1 is asked
  the question with only the step's name and result
  (`step_decide_request` in `packages/rules/src/step-decide.ts`; the
  call is in `packages/runtime/src/run/decide.ts`, 10 s at most). Its
  tokens and cost are added to the run's usage.
- **Deciding** (`step_decision`): 0.7 and above takes the action for
  yes, 0.3 and below the action for no. Any other answer, no
  classifier, or a failed or timed-out call goes on, as the workflow
  would without the question. `step_after` gives the next step:
  skipping past the end, or onto a for_each step, ends the run.
- **Shown:** the run's activity says which way it went and why
  ("decided: no (0.12): stopped the run", "unsettled (0.55): went
  on"), the step list shows it under the step, and a skipped step is
  marked skipped.

Tested: rules, runtime and builder unit tests, and a Postgres test of
saving, reading and versions
(`packages/db/src/versions/versions.postgres.test.ts`).

Not built: the generator choosing a question; Choice questions; going
to any step other than the next but one.

## Workflow options

A workflow can optionally have:

1. **A trigger:** it runs on a schedule (built, above) or on incoming
   work, such as a new issue (planned), rather than when someone
   starts it.
2. **Verification:** checks between steps and before it finishes.
3. **An improvement loop:** it evaluates its past runs, finds
   recurring problems and proposes changes to its steps or skills,
   which are reviewed before they apply.

## Factory

The original design used "factory" for a workflow with triggers,
verification and an improvement loop (see
[workflow options](#workflow-options)). The improvement loop is how a
workflow learns, as equipment is how an agent learns.

A factory is now a saved team with rooms, linked runs and the
decisions waiting on a person ([factory rooms](factory-rooms.md)). The
default team and starters create independent saved agents; a lead
coordinates the specialists it addresses. Factories use the same run
engine as agents and workflows.

The design starts from an empty factory: a lead and member agents that
are templates, not specialists the person has had to configure. The
team is then specialised around the work, with the lead as the main
interface, and rooms organise work involving the whole team or chosen
members. The idea carried over is a starting structure that removes
setup work. It is not a marketplace, a catalogue of personas, a
particular team size, or a copy of the video's UI. A factory starts
from a description of its work, then the conversation with its lead;
see the [UI rules for factories](ui.md#factories).

### New factory dialog

`/factories` is a table like the agents and workflows lists, with a
New factory button that opens a dialog
(`apps/web/src/lib/components/factory/new-factory.svelte`). It holds
the `/new` composer (`components/composer.svelte`, the same
`queue_run` form) with `/factory` already picked, the model picker and
a "Start from a saved team" control. A saved team's Try it opens
`/factories?new&starter=<id>`: the dialog open with that team picked.

The run the composer queues is followed in the dialog itself: the
dialog cancels the navigation to `/new/<run>` and shows
`components/creation/creation-view.svelte` (`embedded`) for it, read
with `get_creation_run` (`apps/web/src/lib/runs.remote.ts`): the
questions, the brief and Just do it now, as on `/new`. When the
factory is saved, its page opens. Without a starter its team is then
fitted to its brief
([changed by asking](#a-factorys-team-changed-by-asking)); with one,
the factory gets the starter's team.

The dialog needs `run:workflow`, as `/new` does. Not tested in a
browser yet.

### The default team

Each tenant has one saved team marked as its default
(`factory_starters.is_default`, at most one per tenant by the
`factory_starters_default` index). It says what a new factory and a
new member start as:

- A factory created without a starter gets the default's members,
  teams and room settings (`created_team` in
  `packages/runtime/src/run/factory.ts`). The factory records no
  `starter_id`: it is not linked to the default.
- New team copies the default's members (`create_starter`,
  `packages/core/src/starters/team.ts`).
- On a team board, an added lead starts as the default's lead and an
  added specialist as its first specialist (`board_presets` in
  `apps/web/src/lib/factory/board/convert.ts`).

The default is created with the tenant: a trigger on
`auth.organization` calls `create_default_starter()`
(`packages/db/sql/001_schema.sql`, end), so sign-up, admin, eval and
test fixtures and the RLS check all get one the same way. It is named
"New members" and holds a built-in "Factory lead" with no tools and an
"Unassigned specialist" with `shell` and `classify`, both with no
model, so the run's model or the tenant's first is used. There is no
fallback at read time: `get_default_starter`
(`packages/db/src/factory-starters.ts`) throws when a tenant has none.

It is edited, changed by asking and versioned as any saved team, and
shows a Default badge on `/factories/teams`. It cannot be deleted
(`delete_factory_starter`). Choosing another team as the default is
not built.

The migration that added it built each existing tenant's default from
its `factory_presets` rows, else the built-ins, then dropped
`factory_presets`, the `presets` change target with its one change,
and the `factory_preset` versions.

### A team from `/new`

The person describes the work on `/new` and Werker decides between an
agent, a workflow and a team.

- **Who decides:** the generator. Its brief
  (`packages/runtime/src/workflow/generate-brief.ts`) says a team is
  for a standing team or an ongoing collaboration directed with many
  requests; work stated once is an agent or workflow, and repeating
  work is a schedule.
- **How:** a team is [shaped](ui.md#shaping-on-new) like anything
  else: questions, then a brief. Once the person approves or starts,
  the generator calls `define_factory` with a name, what the team
  works on, and what done means and what was assumed. What it works on
  is saved as the factory's description and the two lists as
  `factories.brief`
  (`packages/runtime/src/workflow/define-factory.ts`). The worker
  saves the factory with the default team's members on the model
  picked on `/new`, and queues the
  [change that fits the team to the brief](#a-factorys-team-changed-by-asking)
  (`queue_team_fit` in `packages/runtime/src/run/team-fit.ts`). If a
  [planning model](ui.md#planning-model) is set, it writes the team.
- **Once only:** the factory's ID is worked out from the run's ID
  (`run_factory_id` in `packages/db/src/created-factory.ts`), so a
  replayed run makes one factory, and no column links the two.
- **Where the person lands:** the creation page opens the factory's
  page, which follows the fit on its activity stream (`change`).
  `/new/<run>` and `/runs/<run>` of that run redirect there
  afterwards.

Not built or not checked:

- The run that made a team is listed with the runs as "planning": it
  never gets a workflow of its own.
- Whether the generator picks a team too often or too rarely:
  `pnpm eval:generation` has no team case.

### Starters

A starter is a tenant's saved team: name, a one-paragraph purpose, its
teams (`factory_starters.teams`: name and purpose, at least one), each
member (role, team by name, name, instructions, responsibilities,
model, tools) and the room settings. One row in `factory_starters`,
members as JSON. With two or more [teams](factory-rooms.md#teams) a
factory created from it gets the same teams, leads and members
(`starter_team` in `packages/core/src/factory-starters.ts`; a picked
starter on `/new` in `packages/runtime/src/run/picked.ts`). It follows
the template, factory, back-port loop in the video listed under
[sources](#sources). Built 2026-11-27 at spike quality; the page is
`/factories/teams`, titled Teams.

What is built:

- **The page** (`apps/web/src/routes/(app)/factories/teams/`): a card
  per starter with its members' colours and two-letter marks (as in
  the factory chat), its purpose, how many factories use it, their
  requests finished, % succeeded and typical cost over all time
  (`read_starter_work` in `packages/db/src/starters/outcomes.ts`, "too
  little to go on" below 3 finished requests), and "N factories have
  changed since this was saved". With no starters, the tenant's
  factories that have none are shown as cards with Save as starter.
- **New team:** a dialog for a name and purpose; the team starts as a
  copy of the default team's members (`create_starter`,
  `packages/core/src/starters/team.ts`).
- **A starter's page** (`/factories/teams/<id>`, labelled Saved team):
  the shared team page (`apps/web/src/lib/components/team-page/`, the
  same one a factory's Team page uses); members as cards (mark, name,
  role, one line of responsibilities, model and tools); Add member (as
  the default team's first specialist), Remove, Make lead, Move up and
  down, each saved whole and checked against the starter rules (one
  lead, at least one specialist, at most `factory_max_specialists`,
  different names, offered models, the tenant's tools;
  `edit_starter_team`); Edit opens the member editor
  (`components/starter/member-editor.svelte`: auto-growing text,
  searchable model picker, tools as toggles with what each does, "How
  this member will be told", Save only once something changed); room
  settings; outcomes; Try it; Rename; Delete; History.
- **Teams on the board** (built 2026-11-27): the members section is
  the team board (`apps/web/src/lib/components/teams/`, operations in
  `apps/web/src/lib/factory/board/ops.ts`): add a team (created with
  its lead; going from one team to two gives the first team a lead
  too), rename it or change its purpose, remove it, move members
  between teams, make a member its team's lead. Each change saves the
  whole starter with `edit_starter_team` and a reason for the change
  log ("Added team QA", "Moved X to Backend"). The proposal, drift and
  change log diffs show teams renamed, added and removed and members
  moved ("→ X moves Backend → Data"; `team_diff` in
  `packages/rules/src/starters/team-diff.ts`; teams matched by name,
  then lead, then place).
- **Change by asking:** the request box (with `@` for members) queues
  a run on the tenant's planning model (else the lead's) that calls
  `propose_starter_change` with the team as it should be
  (`packages/runtime/src/workflow/starter/`,
  `packages/runtime/src/run/starter-change.ts`). The page follows it
  live and shows the proposal as a diff per member before anything is
  saved; Apply writes it as the next version with the request as the
  reason and the run linked, Discard drops it. It may add, remove or
  change members and teams (1 to 4, the same limits as the board);
  models and tools only from what the tenant offered when asked
  (`starter_proposal_problems`, `settle_starter_proposal` in
  `packages/rules/src/starters/proposal.ts`). A proposal made before
  the starter changed cannot be applied. Rows: `starter_changes`.
- **Drift and copy back:** a factory with `starter_id` whose members
  or room settings differ from the starter is listed with its diff
  (`starter_drift`, `packages/rules/src/starters/diff.ts`) and "Copy
  into starter". Update starter on a factory's Team page shows the
  same diff before saving.
- **Change log:** every write records a `factory_starter` version
  ([versions](definition-versions.md)) with a reason (Saved from
  factory X, the request, Copied from X, Edited X, Added X, Renamed)
  and `definition_versions.run_id` for the run that made it. The page
  shows the newest five with a link to the run.
- **From a factory:** Save as starter on its Team page takes the
  factory's name and the first paragraph of its description
  (`starter_purpose`).
- **New factory dialog:** once the tenant has a starter, a "Start from
  a saved team" control above the composer
  (`components/factory/new-factory.svelte`).
- **In `/new`:** Try it opens the New factory dialog with the starter
  picked; `/new?starter=<id>` still opens `/new` with it picked; `@`
  offers a Starters group. A picked starter makes the run a team: the
  factory gets the starter's members (resolved against the tenant's
  models and tools), room settings and `starter_id`, and no team is
  fitted to the brief (`packages/runtime/src/run/factory.ts`).
- **Resolving at creation:** `resolve_starter_members`
  (`packages/rules/src/factory-starters.ts`) replaces a model the
  tenant no longer offers and drops a tool it does not have.
- **Permissions and audit:** reading needs `view:agent`, changing
  `update:agent`. Audit: `factory.starter_created`,
  `factory.starter_updated`, `factory.starter_deleted`,
  `factory.starter_change_queued`, `factory.starter_change_proposed`,
  `factory.starter_change_failed`, `factory.starter_changed`,
  `factory.starter_change_discarded`. Run again is refused for a
  starter-change run.

Tested:

- Unit: diffs, drift, proposal rules and settling, outcomes, the
  purpose line (`packages/rules/src/starters/*.test.ts`,
  `factory-starters.test.ts`); core with the database mocked
  (`packages/core/src/starters/*.test.ts`); the run, tool and brief
  (`packages/runtime/src/workflow/starter/*.test.ts`,
  `run/starter-change.test.ts`); team edits
  (`apps/web/src/lib/factory/team.test.ts`).
- Browser components: starter card, diff, ask states, member cards and
  team actions, member editor, factory cards with Save as starter
  (`apps/web/src/lib/components/starter/*.svelte.test.ts`).
- In Chrome on 2026-11-27 (dev tenant, real model runs): saved
  "SvelteKit To-Do Factory" as a starter; asked "Make the reviewer
  also check keyboard accessibility", saw the diff, applied it and saw
  it in the change log with its run; changed the factory's turn limit,
  saw the drift notice and diff, copied it back; built "Release notes
  team" with three members (added, edited, made a new lead); Try it on
  it created a factory from it with its three members and no team
  written from the brief. Light, dark and 400px wide.

Not built or not checked:

- The Postgres tests for the new tables were not written; the db
  functions were run once against local Postgres in a rolled-back
  transaction.
- The empty state with factory cards was checked only as a component:
  the tenant had starters by then.
- Telling the person which models were replaced or tools dropped when
  a factory is created from a starter; sharing starters between
  tenants; built-in starters.

### A factory's team changed by asking

A factory's team is changed the way a [starter](#starters) is: a model
proposes the team as it should be after a request, shown as a diff,
and the person applies or discards it. A new factory's team is fitted
to its brief the same way, applied at once. Built 2026-11-28 at spike
quality. The web UI is the factory's Team page
(`/factories/<id>/team`, see [factory rooms](factory-rooms.md#teams));
it passed its component tests but has not been tried in a browser.

How it works:

- **Rows:** a change to a factory is a `starter_changes` row with
  `target = 'factory'` and `factory_id`; `base_updated_at` is
  `factories.updated_at` when it was asked. Triggers move
  `factories.updated_at` on any write to the factory, its members,
  their agents' name or instructions, or its teams
  (`packages/db/sql/001_schema.sql`, end).
- **Ask:** `ask_change` (`packages/core/src/starters/changes.ts`), the
  same for a starter and a factory, queues a run on the planning
  model, else the lead's, with the models and tools the tenant offers
  now (`queue_change`, `packages/db/src/starters/changes.ts`). One
  change is worked on at a time; a new request discards a waiting
  proposal.
- **Run:** the same `starter` phase and `propose_starter_change` tool
  as a starter's (`packages/runtime/src/workflow/starter/`). The model
  is given the factory's team read as starter content with each
  member's sandbox image (`factory_content`,
  `packages/rules/src/starters/factory.ts`) and the factory's
  description and brief. A member with the shell may be given a listed
  image (`factory_image_problems`, `settle_factory_proposal`).
- **Apply:** `plan_factory_change` matches the proposal to the
  factory's rows (teams by name, then lead, then place; members by
  name, then place within their role; members left out are removed).
  `apply_factory_change` (`packages/db/src/teams/change.ts`) writes it
  in one transaction: teams added, renamed, reordered and removed (a
  removed team's rooms become the leads'), members rewritten, moved,
  added with their own agents and removed, and the room settings. It
  records one version of the factory and of each member's agent, with
  the request as the reason and the run. Refused when the factory
  changed after it was asked, or while the team has turns queued,
  running or waiting. It applies to the next turns.
- **Fitting a new factory:** a factory `/new` makes without a starter
  queues a change with `factory_fit_request` and `auto_apply`
  (`queue_team_fit`, `packages/runtime/src/run/team-fit.ts`). The
  brief tells the model to rewrite every member for the brief and to
  add, remove or regroup members and teams as the work needs. When it
  is proposed, the worker applies it (`apply_fitted_team`). While it
  works, no turn is queued in the factory (trigger
  `refuse_turn_during_team_fit`, and `refuse_during_team_fit` in core
  for the message the person reads) and no member is edited
  (`guard_factory_team_fit`). If it fails, the change's own status is
  `failed` with why in `error`; if it was proposed but could not be
  applied, it stays `proposed` with why in `error`, for a person to
  apply or discard. `create_factory` in core no longer fits a team;
  `fit_factory_team` queues the fit for a caller that creates a
  factory itself (the image eval does).
- **Removing a member:** `remove_factory_member`
  (`packages/core/src/teams/remove.ts`,
  `packages/db/src/teams/remove.ts`) sets
  `factory_members.removed_at`; the row stays, so messages and turns
  keep its name (`Factory.former_members`). A removed member is left
  out of the team, routing, mentions, asks, reading along, room
  instructions and new turns. Refused for a lead (another member is
  made lead first), when its team would not stand without it
  (`removal_refusal`, `packages/rules/src/teams/removal.ts`), and
  while the team has turns queued, running or waiting.
- **Deleting a factory:** `delete_factory`
  (`packages/db/src/factory-delete.ts`) deletes it with its teams,
  members, rooms, messages, turns, asks and changes, then the members'
  own agents (an agent a workflow step uses is kept). Runs,
  `run_usage`, `run_totals`, versions and audit events stay; its
  project stays with `factory_id` null. Refused while any of its turns
  or a change to its team is queued, running or waiting. Observability
  → Costs names a factory id with no factory "Deleted factory".
- **Server functions:** `get_change`, `ask_change`, `apply_change` and
  `discard_change` take a target
  (`apps/web/src/lib/team-changes.remote.ts`, the same for a starter
  and a factory); `remove_factory_member` (`factory-teams.remote.ts`)
  and `delete_factory` (`factories.remote.ts`, `delete:agent`); the
  rest need `update:agent`. Audit: the `factory.starter_change_*` and
  `factory.starter_changed` actions with `target` in their data,
  `factory.member_removed`, `factory.deleted`.

Not built:

- Trying a failed fit again: the factory page shows why it failed
  (`components/factory/team-fit.svelte`) and links to the Team page,
  where the team can be changed by asking; no server function queues
  the fit itself again.
- Renaming a factory: there is no server function for it, so its Team
  page has no Rename.

Tested:

- Unit: reading a factory as content, matching a proposal to its rows,
  images (`packages/rules/src/starters/factory.test.ts`); removal
  refusals (`packages/rules/src/teams/removal.test.ts`); the run's
  store with the database mocked, including the fit applied at once
  and a fit that could not be applied
  (`packages/runtime/src/run/starter-change.test.ts`); creation
  queuing the fit (`packages/runtime/src/run/factory.test.ts`).
- Scripted model on Pi Durable: a fit that names an image not listed,
  fixed and applied; a person's change saved and not applied
  (`packages/runtime/src/workflow/starter/factory.test.ts`).
- Postgres (`packages/db/src/teams/change.postgres.test.ts`, same
  switches as the starters test): a stale proposal refused, then one
  applied with a new team, a renamed and a removed member and a
  version with the request; removing a member while the team works, a
  lead and the last member refused, a removed member's message kept
  and a new turn for it refused; deleting a factory with an ask across
  rooms, with its runs, totals, usage, project and versions left.

Not built or not checked:

- Not run on a real model. `pnpm eval:images` now creates the factory
  and calls `fit_factory_team`; it was not run.
- The web UI: asking, the diff, removing a member, deleting a factory
  and showing removed members' names in a room.
- Restoring a factory version brings a removed member back as a new
  member with a new agent: the old agent's history stays with it.
- A deleted factory's change runs stay as runs but are no longer
  marked as changes, so Run again is not refused for them.

### Sources

- **Factory design:**
  [IndyDevDan's small-agent-team demonstration](https://www.youtube.com/watch?v=hYIymEMB9x4),
  08:08–08:21 for empty templates, 09:25 for the lead, and 09:47–11:51
  for rooms.
- **Starters and the owner agent:** the video "The meta software
  factory", 01:56, 06:06–10:26 and 13:35–14:23 for the template,
  factory, back-port loop, and 19:16–23:17 for the owner agent.

## Build order

1. Workflows that run to completion.
2. Triggers.
3. Improvement from the histories of real runs.

A large control plane built before workflows reliably complete
produces little evidence to learn from, so the order matters.

## Things to handle

- A successful run can hide a broken setup: an agent works around
  stale instructions or failing tools and still reports success. A
  step can now say so itself
  ([the agent's account](#the-agents-account)), which depends on the
  agent saying it. The improvement loop needs the run's history, not
  only its final result.
- Durable recovery can repeat external actions, such as opening a pull
  request or sending a notification, after a restart. Those actions
  need deduplication.
- Pi Durable is experimental and its API changes between releases.
