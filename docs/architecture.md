---
title: Werker architecture
---

# Werker architecture

## Workspace structure

```text
apps/web/              SvelteKit UI and Node server; calls core
apps/site/             Public site and blog; static files, UI only
apps/worker/           Starts the run engine; enqueue script
packages/ui/           Theme, logo and UI primitives; no dependencies
packages/domain/       Shared types; no dependencies
packages/rules/        Deterministic decisions over domain values
packages/db/           Postgres access, migrations, row-level security
packages/connections/  Provider adapters, secrets, capability bindings
packages/auth/         Sign-in, sessions, tenants and roles (Better Auth)
packages/core/         Use cases the apps call
packages/runtime/      Run engine: queue claims, Pi harness, workflows
tools/checks/          Executable package and import boundaries
docs/                  Architecture and development documentation
```

Workspace packages use the `@werkerai` npm scope. The project domain
is `werker.cloud`: the public site is planned at the apex and the app
at `app.werker.cloud` ([public site](site-plan.md)).

Workspace package imports use their public `package.json` exports.
Source entrypoints are under each package's `src/index.ts`.

## Dependency direction

| Workspace   | May depend on                        |
| ----------- | ------------------------------------ |
| domain      | nothing                              |
| rules       | domain                               |
| db          | domain                               |
| connections | domain, rules                        |
| auth        | domain, db                           |
| core        | domain, rules, db, connections, auth |
| runtime     | domain, rules, db, connections       |
| ui          | nothing                              |
| web         | core, domain, ui                     |
| site        | ui                                   |
| worker      | runtime, core, domain                |

Each workspace may depend only on the workspaces its policy lists in
`tools/checks/policy.ts`, and third-party packages with an owner are
used only by that owner: `pg` by db, `better-auth` by auth,
`@earendil-works/pi-ai` and `@daytona/sdk` by connections, other
`@earendil-works/*` packages by runtime. SQL lives only in
`packages/db`. See [Executable boundary checks](guardrails.md).

## Packages

- **[domain](../packages/domain/README.md):** workflow requests,
  agents and saved workflows, runs and run events, connections and
  capabilities. Types only.
- **[rules](../packages/rules/README.md):**
  `has_workflow_instructions` and `unmet_capabilities`.
- **[db](../packages/db/README.md):** `create_db` (pool, tenant-scoped
  transactions, a shared `LISTEN` connection), the run queries and the
  migration and RLS-check scripts, and the pool Better Auth uses.
- **[connections](../packages/connections/README.md):** `models_for`
  (a pi-ai model collection whose keys come from a connection),
  `bind_capabilities` and `create_tool_registry`
  ([design](capabilities.md)).
- **[auth](../packages/auth/README.md):** Better Auth with email and
  password and the organization plugin (an organization is a tenant),
  Werker's roles and permissions, session lookup and the operator's
  add-user action ([tenancy and access](tenancy-and-access.md)).
- **[core](../packages/core/README.md):** `queue_run`, `list_runs`,
  `get_run`, `read_run_events`, `watch_run`, `connect_database`,
  `connect_auth` and the sign-in and permission use cases.
- **[runtime](../packages/runtime/README.md):** `start_worker`, which
  claims runs, runs them in Pi Durable and records run events; the
  durable workflow task.

## Apps

- `apps/web`: the starter page, `/runs` and `/runs/<id>` with a live
  event stream, `/workflows` and `/agents` with their detail pages
  ([details](spike-first-run.md#live-run-view)). Product copy lives in
  `apps/web/src/lib/messaging/`, one file per area, re-exported by
  `apps/web/src/lib/messaging.ts`. `GET /api/health` reports process
  liveness only.
- `apps/site`: the landing page, the pages about Werker and the blog,
  prerendered to static files with no server
  ([public site](site-plan.md)). The app's `/` redirects to the
  dashboard or to sign-in.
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

The schema stays squashed in `packages/db/sql/001_schema.sql` while
the design is changing; incremental migrations are not maintained yet.
`pnpm db:migrate` applies the file once, so an edited `001` does not
reach an existing database: `pnpm db:reset` drops the local database
(only on this machine) and rebuilds it: migrations, sandbox network
through the gateway to `registry.npmjs.org`, and the dev seed. The
seed adds the dev user, a connection for each provider key in `.env`,
and the sandbox host from `WERKER_SANDBOX_HOST` in `.env` (for example
`ssh://user@box`); without it, eval cases that need a shell are
skipped. The reset loses runs, workflows, agents and `tenant-b` (which
`pnpm db:rls-check` needs; `pnpm add-user` adds it back).

SvelteKit configuration lives in `apps/web/vite.config.ts`. The
optional root `.env` is read during development and builds, and loaded
by the production start command. `ORIGIN` sets the canonical origin
during the build; runtime `HOST` and `PORT` control the Node listener.

Local environment files, build output, databases, and browser reports
are ignored by Git. [.env.example](../.env.example) contains
non-secret examples.

## Product direction

Werker is intended to scaffold and run workflows from instructions,
with self-hosted and managed cloud options. Generation, runs,
schedules, sign-in, stored secrets and sandboxes work at spike quality
([status](status.md)); billing is not implemented.
