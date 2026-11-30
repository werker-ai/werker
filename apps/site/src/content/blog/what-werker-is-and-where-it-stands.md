---
title: What Werker is, and where it stands
description:
  The first post on the Werker site. What is being built, why it is
  self-hosted first, and what does and does not work today.
updated: 2026-11-30
published: 2026-11-26
---

Werker is being built so that you can describe some work and have it
done by AI agents, without first drawing the workflow yourself. This
post says what exists today, what does not, and how this site is
written.

## The bet

Most tools for automating work ask you to build the automation: pick
the blocks, connect them, and fix it when a step changes. Werker's bet
is that a description is enough. You say what you want done. Werker
builds an agent for a single job, or a workflow of several agents when
the work has stages, and runs it.

That bet is only worth anything if the generated workflow is good
enough to run without editing. So it is measured: a set of described
tasks is generated and run, and each result is checked. The first
measurement ran eight cases once each, and all eight passed. That is a
start, not a pass rate. The next step is several runs per case and
harder cases.

## Agents that do the work, not only call APIs

Each run gets its own sandbox: a container where an agent can run
commands, write files and keep the ones that matter. The sandbox has
no network unless you allow sites for it. Your provider keys are not
placed in it.

A step can finish with a summary and files, fail, or stop and ask you
for something only you can give. A run that is waiting for you stays
paused until you answer, then continues from that step.

## Why self-hosted first

Werker is planned as open source under the MIT licence, and the first
thing being built is the version you run yourself: one Linux server,
Docker Compose and an install script. Your keys and your data stay on
that server.

Two hosted offerings are planned after that. Neither exists yet, and
there are no prices. The [pricing page](/pricing) says what is planned
and in what order.

## Where it stands

Werker is at the quality of a spike. It works end to end on one
machine, and a private single-server install exists. Since 2026-11-30
this site and Werker's own instance of the app are live on one server.
Nothing hosted is open to customers, and the design is still changing.

Working today, among other things:

- Agents and workflows generated from a description, saved, edited and
  run again.
- Runs that resume after a crash without redoing finished steps.
- A sandbox per run.
- Schedules: every hour, day or week.
- Connections to model providers, GitHub, HTTP APIs and MCP servers.
- Sign-in, tenants and roles.
- Tokens and an estimated cost per run, run traces and an audit log.

Not built: billing, anything hosted for customers, triggers on
incoming events, and most automated tests of the backend. The
[status page](/status) lists each thing with how far it has been
tested.

## How this site is written

Every page here states three things separately: what is built, how far
it has been tested, and what is only planned. If you are deciding
whether Werker fits a problem, or you have asked an AI agent to decide
for you, that is the information the decision needs.

For the same reason every page is also served as plain markdown, at
its address plus `.md`, and the whole site is one file at
`/llms-full.txt`.

Start with [is Werker for you?](/fit).
