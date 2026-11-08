---
title: Agents, workflows and factories
aliases: [factory, software factory, workflow, agent model]
---

# Agents, workflows and factories

Planned model; none of it is built yet.

## Agent

One agent doing one job. Its tools come from the
[tool registry](capabilities.md); code it runs goes in a
[sandbox](sandboxes.md).

An agent can save the procedure it worked out (equipment) and replay
it on later runs. Equipment is how an agent learns.

## Workflow

Steps of agents that run in order and share their outputs. Steps are
durable: an interrupted workflow continues from its last completed
step.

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
