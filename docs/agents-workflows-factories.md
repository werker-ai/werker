---
title: Agents, workflows and factories
aliases: [factory, software factory, workflow, agent model]
---

# Agents, workflows and factories

Agents and workflows are built (spike quality). Equipment and
factories are planned.

## Agent

One agent doing one job: a name, standing instructions for its role,
and a default task when run on its own (`agents` table, `Agent` in
`packages/domain/src/agents.ts`). Its tools come from the
[tool registry](capabilities.md); code it runs goes in a
[sandbox](sandboxes.md). Every agent has the same tools for now.

Planned: an agent can save the procedure it worked out (equipment) and
replay it on later runs. Equipment is how an agent learns.

## Workflow

Ordered steps; each step is a task done by one agent, and one agent
can serve several steps (`workflows` and `workflow_steps` tables).
Steps run in order and share their outputs. Steps are durable: an
interrupted workflow continues from its last completed step.

- **Generation:** `/new` takes a description and immediately opens its
  run. The generator chooses an agent for one coherent job, or a
  workflow when explicit stages, handoffs or verification help. Many
  tool calls do not by themselves need a workflow. Its
  `define_workflow` tool saves the chosen kind, name, agents and tasks
  (`packages/runtime/src/workflow.ts`). The worker saves an agent
  linked through `runs.agent_id`, or agents and a workflow linked
  through `runs.workflow_id`, then executes the work without a review
  gate.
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
(`packages/runtime/src/workflow.ts`) with one of three statuses:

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

Results render as markdown from tokens (`marked`'s lexer) into
components; no HTML from model output is inserted. Fenced blocks
become components: ` ```csv ` and ` ```tsv ` a table, ` ```chart ` a
chart (JSON `{type, data, x, y, title}`), ` ```file ` one of the run's
files. Links only open web and mail addresses, and images are shown as
links, so model output cannot load URLs by itself. Files are served
from `/runs/<id>/files/<file_id>` as untrusted: HTML as plain text, no
type sniffing, and a sandboxing content security policy.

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

## Workflow options

A workflow can optionally have:

1. **A trigger:** it runs on incoming work, such as a new issue,
   rather than when someone starts it.
2. **Verification:** checks between steps and before it finishes.
3. **An improvement loop:** it evaluates its past runs, finds
   recurring problems and proposes changes to its steps or skills,
   which are reviewed before they apply.

## Factory

"Factory" is the name for a workflow that has those parts. It is not a
separate engine. Its improvement loop is how a workflow learns, as
equipment is how an agent learns.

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
