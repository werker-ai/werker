# Werker

Describe the work.

Werker lets you describe a task and have it turned into AI agents and
a workflow that runs. You say what you want done; Werker builds the
agents and the steps, then runs them. Instead of wiring blocks
together by hand, you describe the outcome.

The agents work in sandboxes, where they can run code and produce
files, rather than only calling APIs.

Werker also orchestrates factories: a saved team of agents with a lead
and specialists, in up to four teams. You talk to the lead in a room;
it hands work to the specialists, they ask each other and you when
they need to, and the team's runs, files and costs are kept together.
Describe a team on `/new` and Werker writes it
([factories](docs/agents-workflows-factories.md),
[rooms](docs/factory-rooms.md)).

Werker is open source (MIT), with self-hosted and managed cloud
planned
([hosting plan](https://github.com/werker-ai/werker/issues/77)).

Domain: [werker.cloud](https://werker.cloud). npm scope: `@werkerai`.

## Getting started

Requires Node 24.15+ and pnpm 12. The repository pins the pnpm version
in `package.json`.

```sh
pnpm install
pnpm dev
```

`pnpm dev` starts Postgres in Docker. Add provider keys to a root
`.env` (see `.env.example`) or through Admin → Connections.

## Commands

```sh
pnpm dev           # Postgres, migrations, dev seed, web (http://localhost:5230) and worker
pnpm dev:site      # the public site (http://localhost:5232); needs no database
pnpm dev:seed      # dev user auto-dev@werker.local in tenant-a, connections for keys in .env, and the sandbox at WERKER_SANDBOX_HOST
pnpm db:reset      # wipe the local database, then rebuild it (migrations and dev seed)
pnpm check         # formatting, linting, package boundaries, Svelte, and TypeScript (changes nothing)
pnpm format        # format the repository and apply lint fixes
pnpm test:unit     # boundary checks, package, browser, and Node tests
pnpm test:postgres # database tests, on a throwaway Postgres container (needs Docker)
pnpm db:schema     # regenerate packages/db/schema.sql from the migrations
pnpm eval:images   # with a worker running: does planning pick a sandbox image that has what the work uses
pnpm build         # production build of the web app and the public site
pnpm start         # production: set up the database, then run the built web app and the worker
```

Install Chromium before running browser tests for the first time:

```sh
pnpm --filter @werkerai/web exec playwright install chromium
```

CI installs the browser and runs `pnpm check`, `pnpm test`,
`pnpm test:postgres`, `pnpm db:schema --check`, `pnpm build`,
`pnpm docs:index` and `pnpm docs:lint`.

## Installing

To run Werker on a server, see the
[self-hosting guide](docs/self-hosting.md).

## Documentation

Read it at [werker.cloud/docs](https://werker.cloud/docs), or locally
with `pnpx @wiki0/cli ui .` from the root of the repository.

- [Documentation index](docs/index.md)
- [Status and open work](https://github.com/werker-ai/werker/issues/59)
- [Architecture](docs/architecture.md)
- [Executable checks](docs/guardrails.md)
- [Agent guidance](AGENTS.md)

## Licence

[MIT](LICENSE)
