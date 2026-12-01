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
([factories](apps/site/src/content/docs/engineering/agents-workflows-factories.md),
[rooms](apps/site/src/content/docs/engineering/factory-rooms.md)).

Werker is open source (MIT), with self-hosted and managed cloud
planned
([hosting plan](https://github.com/werker-ai/werker/issues/77)).

Domain: [werker.cloud](https://werker.cloud). npm scope: `@werkerai`.

## Getting started

- **To use Werker:** read
  [getting started](https://werker.cloud/docs/getting-started).
- **To work on its code:** read
  [development](apps/site/src/content/docs/engineering/development.md).

## Documentation

- [Werker docs](https://werker.cloud/docs): using it, running it and
  working on its code. Written in `apps/site/src/content/docs/`.
- **Read them locally:** `pnpx @wiki0/cli ui .` from the root of the
  repository.
- [Glossary](docs/glossary.md): where to look for what.
- [Status and open work](https://github.com/werker-ai/werker/issues/59)
- [Agent guidance](AGENTS.md)

## Licence

[MIT](LICENSE)
