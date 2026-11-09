---
title: Agents, workflows and factories
aliases: [factory, software factory, workflow, agent model]
---

# Agents, workflows and factories

Agents and workflows are built (spike quality). Equipment and
factories are planned.

## Agent

One agent doing one job: a name and standing instructions for its role
(`agents` table, `Agent` in `packages/domain/src/agents.ts`). Its
tools come from the [tool registry](capabilities.md); code it runs
goes in a [sandbox](sandboxes.md). Every agent has the same tools for
now.

Planned: an agent can save the procedure it worked out (equipment) and
replay it on later runs. Equipment is how an agent learns.

## Workflow

Ordered steps; each step is a task done by one agent, and one agent
can serve several steps (`workflows` and `workflow_steps` tables).
Steps run in order and share their outputs. Steps are durable: an
interrupted workflow continues from its last completed step.

- **Generation:** the generator's `define_workflow` tool defines a
  workflow name, its agents and its steps
  (`packages/runtime/src/workflow.ts`). The worker saves them as
  agents and a workflow, linked to the run (`runs.workflow_id`).
- **Running:** each step runs in a child conversation whose
  instructions are its agent's. A run keeps a snapshot of the steps
  and agents in `runs.workflow`, so editing an agent changes later
  runs, not one in progress.
- **Running again:** `queue_run` with `workflow_id` runs a saved
  workflow with its agents as they are now. The web app's
  `/workflows/<id>` page does this.
- **Editing:** an agent's name and instructions can be changed at
  `/agents/<id>`. Steps cannot be edited yet, and an agent a step uses
  cannot be deleted.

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
