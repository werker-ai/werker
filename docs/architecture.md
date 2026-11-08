---
title: Werker architecture
---

# Werker architecture

## Workspace structure

```text
apps/web/              SvelteKit UI and Node server; calls core
apps/worker/           Starts the run engine; enqueue script
packages/domain/       Shared types; no dependencies
packages/rules/        Deterministic decisions over domain values
packages/db/           Postgres access, migrations, row-level security
packages/connections/  Provider adapters, secrets, capability bindings
packages/core/         Use cases the apps call
packages/runtime/      Run engine: queue claims, Pi harness, workflows
tools/checks/          Executable package and import boundaries
docs/                  Architecture and development documentation
```

Workspace packages use the `@werkerai` npm scope. The project domain
is `werker.cloud`.

Workspace package imports use their public `package.json` exports.
Source entrypoints are under each package's `src/index.ts`.

## Dependency direction

| Workspace   | May depend on                  |
| ----------- | ------------------------------ |
| domain      | nothing                        |
| rules       | domain                         |
| db          | domain                         |
| connections | domain, rules                  |
| core        | domain, rules, db              |
| runtime     | domain, rules, db, connections |
| web         | core, domain                   |
| worker      | runtime, core, domain          |

Each workspace may depend only on the workspaces its policy lists in
`tools/checks/policy.ts`, and third-party packages with an owner are
used only by that owner: `pg` by db, `@earendil-works/pi-ai` by
connections, other `@earendil-works/*` packages by runtime. SQL lives
only in `packages/db`. See
[Executable boundary checks](guardrails.md).

## Packages

- **[domain](../packages/domain/README.md):** workflow requests, runs
  and run events, connections and capabilities. Types only.
- **[rules](../packages/rules/README.md):**
  `has_workflow_instructions` and `unmet_capabilities`.
- **[db](../packages/db/README.md):** `create_db` (pool, tenant-scoped
  transactions, a shared `LISTEN` connection), the run queries and the
  migration, seed and RLS-check scripts.
- **[connections](../packages/connections/README.md):** `models_for`
  (a pi-ai model collection whose keys come from a connection),
  `bind_capabilities` and `create_tool_registry`
  ([design](capabilities.md)).
- **[core](../packages/core/README.md):** `queue_run`, `list_runs`,
  `get_run`, `read_run_events`, `watch_run`, `connect_database` and
  the development tenant lookup.
- **[runtime](../packages/runtime/README.md):** `start_worker`, which
  claims runs, runs them in Pi Durable and records run events; the
  durable workflow task.

## Apps

- `apps/web`: the starter page, `/runs` and `/runs/<id>` with a live
  event stream ([details](spike-first-run.md#live-run-view)). Product
  copy lives in `apps/web/src/lib/messaging.ts`. `GET /api/health`
  reports process liveness only.
- `apps/worker`: `src/main.ts` starts the run engine; `src/enqueue.ts`
  queues a run or workflow.

## Tooling and checks

- Node 24.15+ and pnpm 12.
- SvelteKit 3 and Svelte 5 with the Node adapter.
- Strict TypeScript and shared `tsconfig.base.json`.
- Tailwind CSS 4.
- Vite+ for development, builds, linting, formatting, and Vitest.
- Playwright Chromium for browser component tests.
- wiki0 for documentation indexing and linting.

Dependency versions are centralised in the pnpm catalogue.
`pnpm check` runs [boundary checks](guardrails.md), workspace type
checks, and root tooling type checks.

## Tests

- `pnpm test:boundaries`: Node tests for the checker and source
  parser.
- `pnpm test:packages`: Vitest tests for the package APIs.
- Web `client` project: `*.svelte.test.ts` in real Chromium.
- Web `server` project: other `*.test.ts` in Node.

`pnpm test:unit` runs all four groups. Tests require no credentials.

## Configuration and deployment

Local development uses Postgres from `compose.yaml` (`pnpm db:up`,
port 54329). The worker reads model keys from the root `.env` through
`nopeek`.

SvelteKit configuration lives in `apps/web/vite.config.ts`. The
optional root `.env` is read during development and builds, and loaded
by the production start command. `ORIGIN` sets the canonical origin
during the build; runtime `HOST` and `PORT` control the Node listener.

Local environment files, build output, databases, and browser reports
are ignored by Git. [.env.example](../.env.example) contains
non-secret examples.

## Product direction

Werker is intended to scaffold and run workflows from instructions,
with self-hosted and managed cloud options. Runs and workflows execute
in a spike-quality engine; workflow generation, scheduling,
authentication, stored secrets, sandboxes and billing are not
implemented.
