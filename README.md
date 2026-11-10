# Werker

Describe the work.

Werker is being built so you can describe a task and have it turned
into AI agents and a workflow that runs. You say what you want done;
Werker builds the agents and the steps, then runs them. Instead of
wiring blocks together by hand, you describe the outcome.

The agents work in sandboxes, where they can run code and produce
files, rather than only calling APIs. Agents and workflows can be
combined into software factories: chains of agents that take work from
a request through to a finished result.

Werker is planned as open source, with self-hosted and managed cloud
options.

## Names

- Domain: [werker.cloud](https://werker.cloud) (nothing is live there
  yet).
- npm scope: `@werkerai`.

## Current state

Spike quality: it works end to end on one machine and is not ready to
deploy. You can describe work in the web app; Werker generates an
agent or a workflow, saves it, runs it and shows the run live. Saved
agents and workflows can be edited, run again and put on a schedule.
Sign-in, tenants, roles, encrypted provider keys and per-run sandboxes
are built. Billing, an install script and most automated backend tests
are not. [Status and next steps](docs/status.md) has the list.

## Getting started

Requires Node 24.15+ and pnpm 12. The repository pins the pnpm version
in `package.json`.

```sh
pnpm install
pnpm dev
```

No service accounts, API keys, or environment files are required for
the starter.

## Commands

```sh
pnpm dev           # Postgres, migrations, dev seed, web (http://localhost:5230) and worker
pnpm dev:seed      # dev user auto-dev@werker.local in tenant-a, connections for keys in .env, and the sandbox at WERKER_SANDBOX_HOST
pnpm db:reset      # wipe the local database, then rebuild it (migrations and dev seed)
pnpm check         # package boundaries, Svelte, and TypeScript
pnpm lint          # type-aware linting
pnpm format        # format the repository
pnpm format:check  # check formatting without changing files
pnpm test:unit     # boundary checks, package, browser, and Node tests
pnpm build         # production build
pnpm start         # run the production Node server
pnpm verify        # checks, tests, build, and documentation validation
```

Install Chromium before running browser tests for the first time:

```sh
pnpm --filter @werkerai/web exec playwright install chromium
```

CI installs the browser and runs `pnpm verify`.

## Self-hosting

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm start
```

The Node server defaults to port 3000. It needs the build output,
workspace package files, and installed dependencies.

Optional settings are documented in [.env.example](.env.example). If
needed, copy it to `.env` at the repository root. `ORIGIN` is read at
build time; rebuild after changing it. `HOST` and `PORT` are read when
the production server starts.

`GET /api/health` returns `{"status":"ok"}`. This is a process
liveness check, not a check of external services.

## Project documentation

- [Documentation index](docs/index.md)
- [Architecture and current boundaries](docs/architecture.md)
- [Executable checks](docs/guardrails.md)
- [Agent guidance](AGENTS.md)

## Licence

[MIT](LICENSE)
