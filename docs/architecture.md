---
title: Werker architecture
---

# Werker architecture

## Workspace structure

```text
apps/web/              SvelteKit transport, UI, and Node server
packages/domain/       Shared runtime-agnostic vocabulary
packages/rules/        Deterministic decisions over domain values
packages/core/         Application use cases
tools/checks/          Executable package and import boundaries
docs/                  Architecture and development documentation
```

Workspace packages use the `@werkerai` npm scope. The project domain
is `werker.cloud`.

Workspace package imports use their public `package.json` exports.
Source entrypoints are under each package's `src/index.ts`.

## Domain

[@werkerai/domain](../packages/domain/README.md) owns the
`WorkflowRequest` type. Its only field is the plain-language
instructions. There is no workflow graph, agent schema, run lifecycle,
or persistence model yet.

It also owns the connection, capability, binding and tool descriptor
types described in
[Connections, capabilities and tools](capabilities.md).

Domain has no dependencies on other Werker workspaces.

## Rules

[@werkerai/rules](../packages/rules/README.md) owns deterministic
decisions. It may depend on domain, but not core or application code.

The starter rule, `has_workflow_instructions`, distinguishes a
non-blank instruction from an empty request. `unmet_capabilities`
lists the capabilities a program needs that are missing or at a
different version. No length limits, execution policies, provider
choices, or billing rules are defined.

## Core

[@werkerai/core](../packages/core/README.md) composes domain contracts
and rules into application use cases.

Currently `prepare_workflow_request` trims instructions and rejects an
empty request. It does not create workflow steps, call a model, or
execute anything.

`create_tool_registry` and `bind_capabilities` hold the tool registry
and turn operator bindings into tools. No concrete adapters exist yet.

Core can gain dependencies on implementation packages as those
capabilities are built. The checker does not invent an allowlist of
future providers or runtime services.

## Web

`apps/web` owns SvelteKit routes and presentation. It declares core as
its application-layer dependency. No workflow route or form is
connected yet.

The starter page reads copy from `apps/web/src/lib/messaging.ts`.
`GET /api/health` reports process liveness only.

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

No environment configuration is required for the starter.

SvelteKit configuration lives in `apps/web/vite.config.ts`. The
optional root `.env` is read during development and builds, and loaded
by the production start command. `ORIGIN` sets the canonical origin
during the build; runtime `HOST` and `PORT` control the Node listener.

Local environment files, build output, databases, and browser reports
are ignored by Git. [.env.example](../.env.example) contains
non-secret examples.

## Product direction

Werker is intended to scaffold and run workflows from instructions,
with self-hosted and managed cloud options. Workflow generation,
execution, scheduling, storage, authentication, provider integration,
and billing are not implemented.
