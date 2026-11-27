---
title: Creation schema (proposal)
aliases: [plan schema, readiness]
---

# Creation schema (proposal)

Status, 2026-11-23:

- Built: the registry and its completeness tests
  ([Executable boundary checks](guardrails.md)); one rule for the
  tools and abilities a run has (`packages/rules/src/tools.ts`); the
  plan (`schedule`, `needs`, `unsupported`), its readiness and the
  Plan card on the run page
  ([Agents, workflows and factories](agents-workflows-factories.md)).
- Built, not yet run against a real connection: the generator can look
  at what is connected. When the run has a service connection, the
  generation conversation gets Code Mode, and its scripts can call the
  tools the registry flags `generator_reads` (`connections_list`,
  `mcp_list_tools`) and no other (`generation_tools` in
  `packages/rules/src/tools.ts`; the `configure` call in
  `packages/runtime/src/workflow/generate-phase.ts`).
  `define_workflow` is callable by the model only. With no service
  connection, generation is unchanged.
- Built, tried in the browser on 2026-11-23: creation asks before it
  saves. The generator's `request_details` tool stops creation for
  details only the person can give, and `/new/<run id>` shows creation
  as it happens and the fields to fill in
  ([Agents, workflows and factories](agents-workflows-factories.md)).
  Work that needs something not set up is not saved: creation stops,
  says what is missing (`runs.pause.setup`) and plans again when
  continued.
- Built 2026-11-27, run five times on a real model, two of them in a
  browser: shaping. A run queued from `/new` asks its questions with
  recommended answers, then stops with a brief (`propose_brief`) that
  the person approves; what done means and what was assumed are saved
  in the plan (`PlanReport.brief`) and given to every step. The
  generator can look something up through a connected search service
  (`look_up`) ([shaping](ui.md#shaping-on-new-2026-11-27)).
- Built, tried with Firecrawl on 2026-11-23: web services. The
  registry lists Tavily, Brave Search, Kagi, Firecrawl, Exa and Linkup
  (`services` in `packages/domain/src/registry.ts`) with what each
  offers (`web_search`, `web`) and the request for it. Admin offers
  them under Web; a connection made from one keeps its id in
  `connections.config.service`. A plan's `web_search` need, or a `web`
  need that names such a connection, is ready without a sandbox
  (`packages/rules/src/plan.ts`), and the generator is told the
  request to write into the step.
- Not built: the rest of the service catalogue in the registry, the
  snapshots of what a model is shown, the rule on which files may
  queue a run, recording the tools a run called, and every `planned`
  registry entry.
- The plan differs from this proposal in two places: it has
  `schedule`, not `trigger`, and it is saved on the run and on the
  item it created, not only on the workflow.

## Why

Schedules, connections, sandbox settings, equipment and factories were
each built with their own types and creation path. The generator sees
only agents and steps.

- The generator can only fill
  `define_workflow {kind, name, agents, steps}`
  (`packages/runtime/src/workflow/define-workflow.ts:29`). A schedule,
  a need or an unsupported part can only be written as prose.
- "What can a run do" is worked out separately in four places:
  `step_abilities` for the generator
  (`packages/runtime/src/run/planning.ts:27-72`), `get_capabilities`
  for the UI (`apps/web/src/lib/runs.remote.ts:143-163`), a SQL `CASE`
  per adapter (`packages/db/src/connections.ts:380-387`) and
  `available` for evals
  (`apps/worker/src/eval/generation.ts:171-193`). They already
  disagree: a `classify@1` binding on an adapter with no
  implementation shows as a UI badge but gives the run no tool
  (`packages/runtime/src/run/connections.ts:71-77`).
- The factory member tool picklist `['shell', 'classify']` is typed in
  six files, while the runtime gate accepts any tool name
  (`packages/runtime/src/run/connections.ts:40-41`).
- `unmet_capabilities` (`packages/rules/src/capabilities.ts`) was
  meant to report what saved work needs that is not provided. No
  production code calls it, and nothing saved records what it needs.

## Design

One **registry** lists every part the platform has. Everything that
describes the platform to a model or a person is derived from it.

- `packages/domain`: the registry as plain `as const` data and the
  types derived from it. No valibot and no logic, so
  `docs/architecture.md:12` ("Shared types; no dependencies") holds.
- `packages/rules`: decisions over the registry (`plan_problems`,
  `abilities_available`, `plan_readiness`).
- Each consumer builds its own input shape from the registry's id
  lists and field definitions. The web form, the generator tool and
  the database do not share one object shape: the web workflow form
  names agents by id, the generator by name
  (`apps/web/src/lib/workflows.remote.ts:254`,
  `workflow/define-workflow.ts:29`).

Every registry entry has a `status`:

| status    | meaning                                                                    |
| --------- | -------------------------------------------------------------------------- |
| `offered` | built, and the generator can use it                                        |
| `built`   | built, not offered to the generator; the entry says why                    |
| `planned` | not built; the generator can name it as the reason a request cannot be met |

### 1. Things: every kind of record that can be created

| id                 | tables                                       | created by today                  | status                                                                    |
| ------------------ | -------------------------------------------- | --------------------------------- | ------------------------------------------------------------------------- |
| agent              | agents                                       | user, generator, factory copy     | offered                                                                   |
| workflow           | workflows, workflow_steps                    | user, generator                   | offered                                                                   |
| schedule           | schedules                                    | user                              | offered (new)                                                             |
| equipment          | agent_equipment                              | running agent, factory copy       | built: learned on a run                                                   |
| run                | runs, run_steps, step_files, factory_turns   | user, scheduler, CLI, factory     | built: a run is the result, not a part                                    |
| factory            | factories                                    | user                              | built: creation from a description is not designed (`docs/ui.md:113-118`) |
| factory_member     | factory_members                              | user, with the factory            | built: same                                                               |
| factory_preset     | factory_presets                              | user                              | built: same                                                               |
| factory_starter    | factory_starters                             | user                              | built: same                                                               |
| room               | factory_threads, factory_thread_participants | user, member agent                | built: same                                                               |
| factory_message    | factory_messages, factory_asks               | user, member agent, finished turn | built: same                                                               |
| connection         | connections, secrets                         | user, CLI                         | built: holds credentials                                                  |
| capability_binding | capability_bindings                          | CLI, automatic                    | built: operator setting                                                   |
| model_allow_list   | tenant_models                                | tenant admin                      | built: admin setting                                                      |
| tenant, member     | auth.organization, auth.member, auth.user    | setup, tenant admin, CLI          | built: access, not work                                                   |
| role_override      | role_permission_overrides                    | tenant admin                      | built: access                                                             |
| instance_settings  | instance_settings                            | instance admin                    | built: operator setting                                                   |
| tenant_limit       | tenant_limits                                | CLI                               | built: operator setting                                                   |

Tables that are records of what happened, not things to create, are
listed with a reason: `run_events`, `run_usage`, `connection_models`,
`schema_migrations`, the remaining `auth` tables.

### 2. Triggers: what starts the work

| id       | status                                                                                                     |
| -------- | ---------------------------------------------------------------------------------------------------------- |
| now      | offered: `/new` runs the work once (`docs/agents-workflows-factories.md:53`)                               |
| schedule | offered (new): every hour, day or week at a time in a time zone (`packages/db/sql/001_schema.sql:681-705`) |
| event    | planned: incoming work such as a new issue (`docs/agents-workflows-factories.md:159-161`)                  |

### 3. Abilities: what an agent can be given

| id             | ready when (the code's real condition)                                          | status                    |
| -------------- | ------------------------------------------------------------------------------- | ------------------------- |
| code           | always (`packages/runtime/src/run/tools.ts:92-101`)                             | offered                   |
| ask_user       | always in a step (`finish_step` status `needs_input`)                           | offered                   |
| classify       | `classify@1` bound to an adapter that has an implementation                     | offered                   |
| shell          | `instance_settings.sandbox_host` set                                            | offered                   |
| files          | shell ready; named files are files of the run's project (`docs/projects.md`)    | offered                   |
| web            | shell ready, network `gateway`, host matches `sandbox_allowed_hosts`            | offered                   |
| provider_api   | shell ready, network `gateway` (`packages/runtime/src/sandbox/open.ts:150-163`) | offered                   |
| http_service   | a saved `http` or `github` connection                                           | offered                   |
| mcp_service    | a saved `mcp` connection                                                        | offered                   |
| github_git     | a `github` connection, shell ready, network `gateway`                           | offered                   |
| team           | the run is a factory turn                                                       | built: factory turns only |
| standing_input | a value the person gives once, kept for every later run                         | planned                   |
| memory         | data kept from one run to the next (only the procedure text is kept today)      | planned                   |
| file_input     | a file the person supplies                                                      | planned                   |
| delivery       | sending the result somewhere, or a notification                                 | planned                   |
| web_search     | search without a named site                                                     | planned                   |

A factory turn also applies the member's `allowed_tools` on top of
these conditions.

### 4. Tools and services

- **Tools**: each tool name maps to the abilities it provides. Tool
  names become a type derived from the registry. `allowed_tools` on a
  factory member stays a list of tool names; its picklist is the
  registry's tools flagged `member_selectable` (`shell`, `classify`
  today, so behaviour does not change).
- **Services**: the connection catalogue
  (`apps/web/src/lib/connection-catalog.ts`) moves into the registry,
  and a connection stores the catalogue id it was created from. Today
  a Slack connection is stored only as `adapter = 'http'`, so nothing
  outside the browser knows it is Slack.

## The plan the generator fills in

Today's four fields stay. New fields are optional, so a generation
already in flight can still replay (`workflow/define-workflow.ts:35`).

| field                             | content                                                                                                                                                                   |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `kind`, `name`, `agents`, `steps` | as today                                                                                                                                                                  |
| `trigger`                         | `{type: 'schedule', every, minute, hour, weekday, time_zone}`                                                                                                             |
| `needs`                           | a list of `{ability, ...}`: `{ability: 'web', hosts}`, `{ability: 'http_service', connection}` or `{ability: 'http_service', service}` when nothing suitable is connected |
| `unsupported`                     | a list of `{part, what, why}` where `part` is a `planned` registry id or `other`                                                                                          |

- The generator's brief is rendered from the registry and the tenant's
  state: each ability with its state, connections (id, name, service,
  last check), saved agents, and the viewer's time zone.
  `step_abilities` goes.
- The viewer's time zone travels in a new `runs.time_zone` column, set
  in the browser when the form is submitted.
- `plan_problems` returns sentences the model can fix, as
  `generated_workflow_problems` does today
  (`packages/rules/src/workflow-steps.ts:45`).
- Saving is one transaction behind the existing replay guard
  (`packages/db/src/generated-workflow.ts:37-40`): agents, workflow,
  schedule (`INSERT ... ON CONFLICT DO NOTHING`, model taken from the
  run) and the plan's needs.
- Needs and the schedule belong to the workflow. When a plan with a
  schedule reuses a saved agent, it is saved as a one-step workflow.
  Otherwise the schedule would run the agent's old task
  (`packages/core/src/runs.ts:102-104`) and replace a schedule the
  user already set (`packages/db/src/schedules.ts:72-85`).
- Factory member agents are removed from the reuse list. A schedule on
  one fails every time it fires (`packages/db/src/runs.ts:322-354`).

`needs` is a forecast: the generator cannot see what an MCP server or
an HTTP API offers. Two things keep it honest. The worker asserts that
the tools it installed equal the registry's tools for the abilities
the readiness function called ready. Later, each run records the tools
it called, and the saved item shows those.

## Readiness

`plan_readiness(needs, facts)` gives each need a state: `ready`,
`needs_setup` with the action and who can do it, or `unsupported`. One
function, `abilities_available(facts)`, replaces the four derivations.
The browser receives states, never the facts: the sandbox host and
allowed hosts are instance-admin settings (`docs/sandboxes.md:143`).

Where readiness is shown, and whether it stops the run, is not
decided.

## Keeping the registry complete

| mechanism                                                                                                                    | catches                                                                     |
| ---------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Tool names are a type from the registry, and only one runtime file may call `defineTool` (an import rule in `tools/checks`)  | a new tool, in any file                                                     |
| A test in `packages/db`: every table and every column is claimed by a thing or by an internal list with a reason             | a new table; a new column such as `agents.model_id`; a new instance setting |
| Adapter and capability lists are exported once, with tests that each maps to the registry                                    | a new connection adapter; a new capability                                  |
| Only registered trigger files may queue a run (an import rule)                                                               | a new trigger with no table, such as a webhook route                        |
| Every model-facing contract (each tool's schema, the generator brief, the step prompt) is compared with a committed snapshot | a new tool option; a new output block                                       |
| A generated page lists every entry by status with its reason; CI fails when the page is stale                                | an entry parked as `built` or excluded to get past the checks               |

Limits:

- The checks guarantee a feature is listed. They cannot guarantee the
  generator is offered it. The generated page is where "built, not
  offered" is visible.
- Not caught: a new global from a library upgrade, an environment
  flag, a change in behaviour that adds no table, column, tool,
  adapter or trigger.

## What happens to the pricing monitor request

"Every morning, check five competitor pricing pages, compare with my
rates and email me what changed."

- `trigger`: every day at 09:00 in the viewer's time zone.
- `needs`: `web` for the hosts, if the pages are named.
- `needs`: `http_service` with a `service` hint for email; readiness
  says no such connection exists.
- `unsupported`: `memory` (yesterday's prices) and `standing_input`
  (the five pages and the rates, if not given). Without
  `standing_input` a scheduled run would ask the same question every
  morning: an answer is kept only in that run's `pause`
  (`packages/runtime/src/run/resume.ts:64-86`).

## Phases

1. Registry, one availability function, the completeness mechanisms.
   No change in behaviour.
2. Plan: `trigger`, `needs`, `unsupported`; saving a schedule; needs
   stored; generation eval cases for recurring work, a missing
   connection, web hosts and an unsupported part.
3. Readiness shown to the user.
4. Each of these enters through the registry: `standing_input`,
   services and what a connection can do, factory creation from a
   description, `memory`, `delivery`.

## Constraints

- New columns (`runs.time_zone`, needs on `workflows`) reach an
  existing database only through `pnpm db:reset`
  (`docs/architecture.md:115-125`); `docs/self-hosting.md:162-165`
  says not to reset a populated installation.
- Phase 2 changes a documented behaviour: today the generator refuses
  in prose when the work cannot be done, and the eval accepts that
  (`docs/generation-check.md:37`).

## What the reviews changed

- No valibot or logic in `packages/domain`.
- `status` on every entry, including `planned`, so "unsupported" is
  checked against the registry and is not free prose.
- Triggers are their own list; `schedule` is one kind.
- `kind` stays; new plan fields are optional.
- `allowed_tools` stays tool names. Abilities cannot be permissions:
  `shell`, `files` and `web` are one tool.
- Readiness uses the code's real conditions. The first draft's "last
  check ok" would have changed which tools a run gets.
- The check moved out of `tools/checks`, which may not import
  `@werkerai/domain` (`tools/checks/policy.ts:31`), into package tests
  and two import rules.
- Column-level claims, the contract snapshots and the generated page
  were added. The SQL `CHECK` parser and the eval coverage test were
  dropped.
- Added things: tenant, member, tenant_limit. Added ability:
  provider_api.
- Schedule and needs attach to the workflow, with the one-step
  workflow rule for a reused agent.
