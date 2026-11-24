---
title: Agents, workflows and factories
aliases: [factory, software factory, workflow, agent model]
---

# Agents, workflows and factories

Agents, workflows, equipment and schedules are built at spike quality.
Factories add saved teams, [rooms](factory-rooms.md) where members
talk to each other, and a decisions inbox; sandbox execution inside a
factory is still to be validated.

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
  events (`packages/runtime/src/creation-feed.ts`). When the work
  cannot be done without something only the person can give, the
  generator calls `request_details`: nothing is saved, the run waits
  as `needs_input` with one field per question
  (`runs.pause.questions`), and the answers (`answer_creation`) start
  creation again with them. A request that cannot be created fails
  with the generator's reason and nothing saved. `/runs/<id>`
  redirects to `/new/<id>` until the work is saved.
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

## Step results

Each step ends by calling `finish_step`
(`packages/runtime/src/workflow/step-tools.ts`) with one of three
statuses:

- **done:** a markdown summary, plus paths of files under `/work` to
  keep. The worker copies those files out of the sandbox into
  `run_files` (at most 20 files of 10 MB each per step,
  `packages/runtime/src/files.ts`). The next step gets the summary and
  the file paths. The run's result is the last step's summary.
- **needs_input:** a question only the person who asked can answer.
  The run stops as `needs_input` with where it stopped in
  `runs.pause`; its sandbox is kept. The answer (`answer_run`) queues
  it again, and that step starts over with the question and answer.
  Each resume is a new durable task (`runs.resumes` counts them).
- **failed:** why the task cannot be done; the run fails.

A step that answers in prose without calling `finish_step` is taken as
done, with its answer as the summary. Every report is kept in
`run_steps`.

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

The original design used "factory" for a workflow with those parts.
Its improvement loop is how a workflow learns, as equipment is how an
agent learns.

The [factory teams plan](factory-teams-plan.md), approved 2026-11-16,
expands this into a persistent workspace containing a team, threads,
linked workflows/runs and outstanding human decisions. Templates
create independent saved agents; a lead coordinates addressed
specialist work. This is planned implementation, not built behaviour
yet. It reuses the existing run engine rather than introducing a
second one.

## Build order

1. Workflows that run to completion.
2. Triggers.
3. Improvement from the histories of real runs.

A large control plane built before workflows reliably complete
produces little evidence to learn from, so the order matters.

## Things to handle

- A successful run can hide a broken setup: an agent works around
  stale instructions or failing tools and still reports success. The
  improvement loop needs the run's history, not only its final result.
- Durable recovery can repeat external actions, such as opening a pull
  request or sending a notification, after a restart. Those actions
  need deduplication.
- Pi Durable is experimental and its API changes between releases.
