---
title: Status and next steps
aliases: [roadmap, progress, gaps, next steps, todo]
---

# Status and next steps

What is built, what is not, and what is next. Werker runs end to end
on one machine; none of it is deployed or hardened. Each owning doc
says what was tested and how.

## Goals

- Describe the work; Werker builds the agents and workflow and runs
  them.
- Agents do real work in sandboxes.
- Runs survive crashes and resume without redoing finished work.
- Multi-tenant in every offering.
- Agents, then workflows, then factories; workflows finish reliably
  first, then triggers, then improvement from run histories.
- Self-hosting first, then a hosted instance the operator uses to
  learn what runs cost, then hosted for customers
  ([hosting plan](hosting-plan.md)).

## Built

Creating work

- **Generation** of agents and a workflow from a description, saved
  and re-runnable; checked by evals
  ([agents, workflows and factories](agents-workflows-factories.md),
  [generation check](generation-check.md)).
- **Shaping, `@` mentions and `/` commands on `/new`** ([ui](ui.md)).
- **Factories:** saved teams, rooms, an inbox for paused runs,
  starters ([factory rooms](factory-rooms.md), [ui](ui.md)). A
  factory's team is changed by asking, as a starter's is, and a new
  factory's team is fitted to its brief that way; members can be
  removed and factories deleted, on the factory's Team page (the same
  page as a saved team's). Tested with unit, scripted-model, Postgres
  and component tests, not on a real model or in a browser
  ([changed by asking](agents-workflows-factories.md#a-factorys-team-changed-by-asking)).
  Starters are built and changed on the Teams page, by hand or by
  asking with a diff first, show how their factories did and which
  drifted, keep a change log, and can be picked on `/new` or in the
  New factory dialog, which holds the `/new` composer
  ([starters](agents-workflows-factories.md#starters)).
- **Teams inside a factory:** a factory lead and up to 4 teams of a
  lead and up to 4 members, built on a board for starters and
  factories, with rooms per team, a leads' room and who-may-ask-whom
  enforced in the tools; spike quality
  ([teams](factory-rooms.md#teams)).
- **Schedules, equipment (first version) and step results**
  ([agents, workflows and factories](agents-workflows-factories.md)).
- **Versions, history and restore**
  ([versions](definition-versions.md)).
- **Projects:** files kept between runs, versions, a files page and
  running a project in its own sandbox ([projects](projects.md)).

Running

- **Postgres queue**, leases, several runs per worker with caps,
  durable resume, live updates
  ([database and events](database-and-events.md)).
- **Sandboxes:** Docker with gVisor, Daytona, Docker Cloud Sandboxes,
  images ([sandboxes](sandboxes.md)).
- **Connections** to model providers, GitHub, HTTP APIs and MCP
  servers, with sealed keys ([integrations](integrations.md)); bound
  capabilities `classify@1` and `shell@1`
  ([capabilities](capabilities.md)).

Platform

- **Sign-in, tenants and roles**
  ([tenancy and access](tenancy-and-access.md)).
- **Self-host install** ([self-hosting](self-hosting.md)).
- **Audit log, costs, run traces, metrics, visitor analytics**
  ([observability](observability.md)).
- **Scores** ([scores](scores.md)).
- **Package boundaries and size checks**
  ([guardrails](guardrails.md)).
- **How it works maps** ([maps](maps.md)).
- **Public site** ([public site](site-plan.md)).

## Not built

- Runs cannot move between worker machines
  ([database and events](database-and-events.md#not-built)).
- The improvement loop that proposes changes from low scores and
  workarounds; triggers on incoming work; verification.
- Replaying equipment as a program with no model in the loop.
- Decision models making the platform's own decisions; today
  `classify@1` only judges scores and is a tool agents can call
  ([decision models plan](decision-models.md)).
- Instance model connections shared with tenants, tenants bringing
  their own sandbox host, credits and billing
  ([hosting plan](hosting-plan.md)).
- [Live previews](sandboxes.md#live-previews-planned) of dev servers
  inside a run's sandbox.
- OAuth connections and a hosted app catalogue
  ([integrations](integrations.md)).
- Connections owned by a user or a factory. Every connection belongs
  to the tenant, so every member's runs can use it
  ([tenancy and access](tenancy-and-access.md)). Two users in one
  tenant who each connect their own GitHub App would each reach the
  other's repositories. Today a user who needs their own repositories
  kept apart needs their own tenant. Open: owner per user, per
  factory, or both.
- Telemetry beyond the audit log: factory conversations, idempotency
  keys for external actions, trace retention
  ([observability](observability.md)).
- Backend test coverage: `pnpm test` runs no database, worker or
  sandbox tests.
- Reconnecting when the database restarts.
- Deployment of the hosted instance and the public site.

## Next

1. Make runs movable between workers, before running more than one
   worker machine.
2. Telemetry gaps and backend tests.
3. Triggers and the improvement loop, once workflows finish reliably.
