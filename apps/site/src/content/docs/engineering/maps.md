---
title: How it works maps
description:
  "How the app's How it works maps are drawn, what updates by itself
  and what fails when it is stale."
updated: 2026-11-30
aliases: [process map, app map, how it works, maps]
---

# How it works maps

`/how-it-works` (sidebar, Help; also in the command palette) draws two
maps with Svelte Flow. Choosing a stage shows it in full in a panel
beside the map, which stays open as other stages are chosen. Under
each map the stages are also listed by name, each opening the same
panel, so they can be reached without the canvas and found by a search
of the page.

## The two maps

- **How work moves:** one card per stage of the process, in rows (Set
  up, Describe, Start a run, Do the work, Follow, Factories). Stages
  and links are in `apps/web/src/lib/maps/process-map.ts`; their words
  are in `apps/web/src/lib/messaging/maps.ts`.
- **How the code fits:** one card per workspace, with an arrow to each
  workspace it may import. Nothing is written by hand except each
  workspace's two-line description.

## What updates by itself

- **Records, tables, tools, abilities, triggers and adapters** in a
  stage's panel are read from the [registry](registry.md) in
  `packages/domain` when the page is drawn (`stage-facts.ts`): the
  summary, the tables, who creates it, and whether it is planned.
- **A stage is drawn as planned** while every trigger it names is
  planned in the registry.
- **The code map** is built from `tools/checks/policy.ts`. The web app
  cannot import that file, so `pnpm docs:maps` writes
  `apps/web/src/lib/maps/app-map.generated.ts` from it. Columns and
  faint arrows are worked out from the dependencies (`layout.ts`).

A doc a stage names opens on werker.cloud in a new tab
(`apps/web/src/lib/docs-site.ts`); a self-hosted install may be older
than the docs it opens.

## What fails when the app changes and a map does not

- `tools/checks/app-map.test.ts` (in `pnpm test:boundaries`): the
  generated file no longer matches the policy. Run `pnpm docs:maps`.
- `apps/web/src/lib/maps/process-map.test.ts`:
  - a thing, record table, tool, ability or trigger in the registry is
    on no stage;
  - a run status is on no stage (a new `RunStatus` also fails to
    compile there);
  - a stage's page or one of its source files no longer exists;
  - a workspace in the policy has no description, which also fails the
    type check of `messaging/maps.ts`.

## What is still written by hand

The stages themselves, their order, the links between them and their
two-line summaries. Nothing checks that a summary is still true: when
a flow changes, read the stages it touches.
