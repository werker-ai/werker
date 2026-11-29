---
title: Creation schema (proposal)
aliases: [plan schema, readiness]
---

# Creation schema (proposal)

Why the registry and the plan exist, and the decisions behind them.
The registry and the plan are built; this page keeps the reasoning.

- The list of parts, with the status and reason of each:
  [Registry](registry.md), generated from
  `packages/domain/src/registry.ts`.
- The tests that keep the registry complete:
  [the registry section of the executable checks](guardrails.md#the-registry).
- How the generator fills in and saves a plan (`schedule`, `needs`,
  `unsupported`, the brief), and the Plan card on the run page:
  [Agents, workflows and factories](agents-workflows-factories.md).
- Shaping before anything is saved: [shaping](ui.md#shaping-on-new).

## Why

Schedules, connections, sandbox settings, equipment and factories were
each built with their own types and creation path, and the generator
saw only agents and steps. It could not say that work repeats, needs a
service that is not connected, or asks for something the platform does
not have, except in prose.

The same question, "what can a run do", was also answered in several
places that could disagree. A `classify@1` binding on an adapter with
no implementation showed as a badge in the UI but gave the run no
tool. One rule now answers it (`packages/rules/src/tools.ts`,
`abilities_available`).

## Decisions

- **One registry.** It lists every part the platform has. What
  describes the platform to a model or a person is derived from it.
- **Data in `packages/domain`, decisions in `packages/rules`.** The
  registry is plain `as const` data with no valibot and no logic, so
  `packages/domain` keeps no dependencies. `plan_problems`,
  `abilities_available` and `plan_readiness` are in `packages/rules`.
- **No shared input shape.** Each consumer builds its own from the
  registry's id lists. The web workflow form names agents by id, the
  generator by name.
- **A status on every entry, `planned` included.** `offered` is built
  and usable by the generator. `built` is built and not offered, with
  a reason. `planned` is not built; the generator can name it as the
  reason a request cannot be met. "Unsupported" is therefore checked
  against the registry and is not free prose.
- **Triggers are their own list.** `schedule` is one kind of trigger.
  The plan has `schedule`, not `trigger`, and is saved on the run and
  on the item it created.
- **New plan fields are optional**, so a generation already in flight
  can still replay.
- **Abilities are not permissions.** `shell`, `files` and `web` are
  one tool, so a factory member's `allowed_tools` stays a list of tool
  names.
- **Readiness uses the code's real conditions** (sandbox host set,
  network `gateway`, a saved connection), not a looser one such as
  "last check ok", which would change which tools a run gets. The
  browser receives states, never the facts, because the sandbox host
  and allowed hosts are instance-admin settings.
- **`needs` is a forecast.** The generator cannot see what an MCP
  server or an HTTP API offers.
- **A schedule and its needs belong to the workflow.** When a plan
  with a schedule reuses a saved agent, it is saved as a one-step
  workflow. Otherwise the schedule would run the agent's old task and
  replace a schedule the user already set.
- **Factory member agents are not offered for reuse.** A schedule on
  one would fail every time it fired.
- **The registry check lives in package tests and two import rules**,
  not in `tools/checks`, which may not import `@werkerai/domain`
  (`tools/checks/policy.ts`).
- **Standing input is a gap, not a detail.** Without a value kept for
  later runs, a scheduled run would ask the same question every
  morning: an answer is kept only in that run's `pause`.
  `standing_input` is `planned` in the registry for this reason.

## Worked example

"Every morning, check five competitor pricing pages, compare with my
rates and email me what changed."

- `schedule`: every day at 09:00 in the viewer's time zone.
- `needs`: `web` for the hosts, if the pages are named.
- `needs`: `http_service` with a `service` hint for email; readiness
  says no such connection exists.
- `unsupported`: `memory` (yesterday's prices) and `standing_input`
  (the five pages and the rates, if not given).

## Limits

- The registry checks show that a feature is listed. They do not show
  that the generator is offered it; [Registry](registry.md) is where
  "built, not offered" is read.
- Not caught: a new global from a library upgrade, an environment
  flag, or a change in behaviour that adds no table, column, tool,
  adapter or capability.
- A new column reaches an existing database only through
  `pnpm db:reset`; see [self-hosting](self-hosting.md) before
  resetting a populated installation.

## Open work

Snapshots and a rule on files that queue a run:
[#42](https://github.com/werker-ai/werker/issues/42). Tools a run
called, on the saved item:
[#43](https://github.com/werker-ai/werker/issues/43). The `planned`
registry entries: [#44](https://github.com/werker-ai/werker/issues/44)
and, for the `event` trigger,
[#7](https://github.com/werker-ai/werker/issues/7).
