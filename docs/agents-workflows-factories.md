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
  role preset is kept as a version, with who made it. The History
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
parsed whole, not as it streams. Links only open web and mail
addresses, and images are shown as links, so model output cannot load
URLs by itself. Files are served from `/runs/<id>/files/<file_id>` as
untrusted: HTML as plain text, no type sniffing, and a sandboxing
content security policy.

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
decisions waiting on a person ([factory rooms](factory-rooms.md)).
Role presets and starters create independent saved agents; a lead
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
(`apps/web/src/lib/components/factory/create-factory.svelte`). It asks
only for a name and what the team works on, and resolves the rest:

- **Members:** the lead preset and one specialist preset, then
  [written from the brief](#a-factorys-team-from-its-brief). A Team
  control adds specialists or copies a saved agent instead; that team
  is kept as set up. A saved [starter](#starters) can supply the whole
  team instead.
- **Name, instructions, responsibilities, model and tools:** from the
  role's preset. A model picked in the dialog overrides the presets'
  models for the whole team.

Each member's name, instructions, responsibilities, model and tools
are edited afterwards in one form in the Team sheet.

### Role presets

What a new lead or a new specialist starts as, per tenant: name,
instructions, responsibilities, model and allowed tools. They are used
when a factory is created without a starter, when a team is created
with New team, and when a member is added to a team. The built-in
presets are in `packages/domain/src/factories.ts`; a tenant's edited
version is a row in `factory_presets` (one per role). Until a preset
is edited, its model is the first the tenant offers, a lead has no
tools and a specialist has every tool the tenant has. Editing a preset
changes members created afterwards only.

On `/factories/presets` they are the "New members start as…" section
under the teams
(`apps/web/src/lib/components/starter/presets.svelte`): two member
cards, each with Edit (the member editor below, with Reset to
built-in), History, and a request box that changes them by asking. A
change by asking uses the same rows, run and diff as a starter's
(below), with `starter_changes.target = 'presets'` and the presets as
they were in `base`. The model may change only names, instructions and
responsibilities; models, tools and the two roles are kept
(`settle_preset_proposal`, `preset_proposal_problems` in
`packages/rules/src/starters/presets.ts`). Applying writes each
changed preset as its next version with the request as the reason and
the run (`apply_preset_change`,
`packages/core/src/starters/presets.ts`). It is refused once the
presets were edited after the request.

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
  saves the factory with the lead and specialist presets on the model
  picked on `/new`, and queues the run that
  [writes the team from the brief](#a-factorys-team-from-its-brief)
  (`packages/runtime/src/run/factory.ts`). If a
  [planning model](ui.md#planning-model) is set, it writes the team.
- **Once only:** the factory's ID is worked out from the run's ID
  (`run_factory_id` in `packages/db/src/created-factory.ts`), so a
  replayed run makes one factory, and no column links the two.
- **Where the person lands:** the creation page opens the factory's
  page, where the team setup is followed live. `/new/<run>` and
  `/runs/<run>` of that run redirect there afterwards.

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
`/factories/presets`, titled Teams.

What is built:

- **The page** (`apps/web/src/routes/(app)/factories/presets/`): a
  card per starter with its members' colours and two-letter marks (as
  in the factory chat), its purpose, how many factories use it, their
  requests finished, % succeeded and typical cost over all time
  (`read_starter_work` in `packages/db/src/starters/outcomes.ts`, "too
  little to go on" below 3 finished requests), and "N factories have
  changed since this was saved". With no starters, the tenant's
  factories that have none are shown as cards with Save as starter.
- **New team:** a dialog for a name and purpose; the team starts as a
  lead and a specialist from the role presets (`create_starter`,
  `packages/core/src/starters/team.ts`).
- **A starter's page** (`/factories/presets/<id>`): members as cards
  (mark, name, role, one line of responsibilities, model and tools);
  Add member (from the specialist preset), Remove, Make lead, Move up
  and down, each saved whole and checked against the starter rules
  (one lead, at least one specialist, at most
  `factory_max_specialists`, different names, offered models, the
  tenant's tools; `edit_starter_team`); Edit opens the member editor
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
  into starter". Update starter on a factory's Team sheet shows the
  same diff before saving.
- **Change log:** every write records a `factory_starter` version
  ([versions](definition-versions.md)) with a reason (Saved from
  factory X, the request, Copied from X, Edited X, Added X, Renamed)
  and `definition_versions.run_id` for the run that made it. The page
  shows the newest five with a link to the run.
- **From a factory:** Team → Save as starter takes the factory's name
  and the first paragraph of its description (`starter_purpose`).
- **New factory dialog:** once the tenant has a starter, a "Start
  from" control beside the model picker
  (`components/factory/create-factory.svelte`).
- **In `/new`:** Try it opens `/new?starter=<id>` with the starter
  picked; `@` offers a Starters group. A picked starter makes the run
  a team: the factory gets the starter's members (resolved against the
  tenant's models and tools), room settings and `starter_id`, and no
  team is written from the brief
  (`packages/runtime/src/run/factory.ts`).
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

- Unit: diffs, drift, proposal rules and settling, outcomes, preset
  proposals, the purpose line
  (`packages/rules/src/starters/*.test.ts`,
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
  saw the drift notice and diff, copied it back; asked the presets
  "Make the specialist write tests first", saw the diff, discarded it;
  built "Release notes team" with three members (added, edited, made a
  new lead); Try it on it created a factory from it with its three
  members and no team setup. Light, dark and 400px wide.

Not built or not checked:

- The Postgres tests for the new tables were not written; the db
  functions were run once against local Postgres in a rolled-back
  transaction.
- The empty state with factory cards was checked only as a component:
  the tenant had starters by then.
- Applying a presets proposal writes each preset in its own
  transaction, not one.
- Telling the person which models were replaced or tools dropped when
  a factory is created from a starter; sharing starters between
  tenants; built-in starters.

### A factory's team from its brief

The idea is an "owner" agent that takes a factory from empty to
running by writing its members' missions from a one-line purpose, as
in the video listed under [sources](#sources). Werker has no standing
owner agent and no approval step: the write is one run, and
[History](definition-versions.md) is the undo. It reuses creation
rather than adding a second generator.

What the person sees:

- **When it runs:** a factory created in the dialog with a brief, no
  starter, and the team left as the dialog first shows it (the lead
  preset and one specialist preset). `specialises_at_creation` in
  `packages/rules/src/factory-team.ts` is the rule.
- **When it does not:** an empty brief, a starter, or any change in
  the Team control (another specialist, a copied saved agent). Those
  teams are kept as the person set them up. `create_factory` only does
  it when the caller asks (`specialise`), which the web app does and
  the evals do not.
- **What is written:** for the lead and each specialist, a name,
  responsibilities on one line and standing instructions. The
  generator chooses 1 to 4 specialists (`factory_max_specialists`),
  never fewer than the factory has: a member is not removed, as it may
  have conversations. When the brief has separate streams of work it
  may instead propose 2 to 4 [teams](factory-rooms.md#teams), each
  with a name, a one-line purpose, a lead and at most 4 members; small
  work keeps one team (`define-team.ts`, checked with
  `team_plan_problems`, written by `apply_team_setup` with
  `packages/db/src/teams/setup.ts`). Set up again, it is given the
  current teams and may rename, add, remove or move. Not run on a real
  model with teams.
- **What is not its choice:** models. A member keeps its model, and an
  added specialist gets the first specialist's. Tools are only ever
  narrowed: a member may be given those it has now that the tenant
  still has; an added specialist, the specialist preset's. A tool
  outside that is refused by `define_team` and filtered again when the
  team is saved.
- **The page:** the factory opens at once. While the run works, the
  factory page shows "Setting up the team from your brief…" with what
  the generator last said, live
  (`apps/web/src/lib/components/factory/team-setup.svelte`). When it
  is done the page lists who each member is in one line, until the
  factory has a conversation.
- **A message sent early:** the composer stays usable and keeps what
  is typed, but Start conversation is off until the team is written,
  and says so. The server refuses a message in that time too
  (`send_factory_message`, and a trigger on `factory_turns`), so no
  turn runs on the preset lead and none is lost.
- **Failure:** no model for the lead, a model error, or a team that
  never fits the bounds. The factory keeps the members it had, the
  page says why, and Try again queues it again. Nothing is half
  written: the members are written in one transaction, once
  (`apply_team_setup`), also when the run is retried or re-claimed.
- **Again:** Team → Set up from the brief (`team-setup-again.svelte`)
  edits the brief and rewrites every member, whoever wrote it. Refused
  while the team is working. It needs `update:agent`.
- **Cost and audit:** the run's usage is recorded like any run and
  counted as the factory's on `/observability`. Audit events:
  `factory.team_setup_queued`, and from the worker as `system`,
  `factory.team_set_up` and `factory.team_setup_failed`.

How it works:

- **Queue:** `set_up_team` (`packages/core/src/factory-team.ts`)
  queues an ordinary run on the lead's model and records it in
  `factory_team_setups`, in one transaction
  (`packages/db/src/factory-team.ts`). `create_factory` calls it after
  the factory is saved; a setup that cannot be queued is recorded with
  its reason and the factory is still created.
- **Run:** the worker starts the workflow task at its `team` phase
  (`packages/runtime/src/workflow/team-phase.ts`) instead of
  `generate` or `step`. A generator conversation is given the brief,
  each member with the tools it may have, and one tool, `define_team`
  (`define-team.ts`). It has no sandbox and no other tool.
- **Check:** `team_problems` (`packages/rules/src/factory-team.ts`)
  returns sentences the generator can fix: too few or too many
  specialists, missing or overlong text, a repeated name, a tool the
  member may not have. `resolved_team` narrows the tools again before
  saving.
- **Write:** `apply_team_setup` rewrites the members and adds
  specialists in one transaction, once per setup, and only for the
  attempt that holds the run's lease. It records one version of the
  factory and of each member's agent, as `system`.
- **Follow:** the generator's `creation` run events are the same as
  `/new`'s; the factory page reads them through `watch_team_setup`
  (`apps/web/src/lib/factory-team.remote.ts`).
- **End:** the run finishes `done` with who is on the team as its
  result, or `failed` with the members as they were.

Tested: the rules, the tool (pinned by a snapshot) and the brief as
unit tests; the phase on Pi Durable with a scripted model
(`team-phase.test.ts`, `scripted_models` in `packages/connections`);
the writes on a throwaway Postgres (`factory-team.postgres.test.ts`);
the page's parts as browser component tests.

Not built or not checked:

- Not run on a real model, and `pnpm eval:generation` has no case for
  it. Whether the team it writes is good enough to start from is
  unknown.
- A conversation with the person about the team: the generator cannot
  ask a question.
- Reading the brief at `/new`, or from a starter at creation.
- Removing or merging members when a team is set up again.
- Showing what changed before it is written; History shows it after.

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
