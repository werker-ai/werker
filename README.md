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

Spike quality: it works end to end locally, and a private VPS install
is available. It is not hardened for public deployment. You can
describe work in the web app; Werker generates an agent or a workflow,
saves it, runs it and shows the run live. Saved agents and workflows
can be edited, run again and put on a schedule. Sign-in, tenants,
roles, encrypted provider keys and per-run sandboxes are built.
Billing, an install script and most automated backend tests are not.
[Status and next steps](docs/status.md) has the list.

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
pnpm dev:site      # the public site (http://localhost:5232); needs no database
pnpm dev:seed      # dev user auto-dev@werker.local in tenant-a, connections for keys in .env, and the sandbox at WERKER_SANDBOX_HOST
pnpm db:reset      # wipe the local database, then rebuild it (migrations and dev seed)
pnpm check         # formatting, linting, package boundaries, Svelte, and TypeScript (changes nothing)
pnpm format        # format the repository and apply lint fixes
pnpm test:unit     # boundary checks, package, browser, and Node tests
pnpm eval:images   # with a worker running: does planning pick a sandbox image that has what the work uses
pnpm build         # production build of the web app and the public site
pnpm start         # run the production Node server
```

Install Chromium before running browser tests for the first time:

```sh
pnpm --filter @werkerai/web exec playwright install chromium
```

CI installs the browser and runs `pnpm check`, `pnpm test`,
`pnpm build`, `pnpm docs:index` and `pnpm docs:lint`.

## Self-hosting

A private Linux installation is available using Docker Compose:

```sh
deploy/install.sh
```

This checks Docker, installs gVisor if it is missing, starts Postgres,
migrations, the web app and worker, and generates internal secrets
automatically. Create your administrator account in the browser and
add provider keys through **Admin → Connections**. The same screen
connects GitHub, HTTP APIs and remote MCP servers; see
[integration onboarding](docs/integrations.md). No manual `.env` setup
is needed.

The app listens only on `127.0.0.1:5231`. For a VPS, access it through
an SSH tunnel, or pass `--domain` for HTTPS (untested). See the
[self-hosting guide](docs/self-hosting.md) for prerequisites,
setup-code retrieval, access and storage.

This is still a spike, not a hardened public deployment. Backups,
upgrades and account recovery need further work.

## Project documentation

- [Documentation index](docs/index.md)
- [Architecture and current boundaries](docs/architecture.md)
- [Executable checks](docs/guardrails.md)
- [Agent guidance](AGENTS.md)

## Licence

[MIT](LICENSE)
