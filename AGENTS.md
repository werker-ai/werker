# Working on Werker

Start with the [README](README.md) and
[glossary of the docs](docs/glossary.md).

## Current state

Werker is planned as a platform where a user describes a task and it
is turned into AI agents and a workflow that runs in sandboxes, where
agents can run code and produce files. Agents and workflows can be
combined into software factories.

Spike quality: generation, durable runs, sandboxes, sign-in and
workspaces work end to end on one machine. The site and the app are
deployed on Coolify
([self-hosting](apps/site/src/content/docs/self-hosting.md#on-coolify));
none of it is hardened, and the design is still changing.
[The status epic](https://github.com/werker-ai/werker/issues/59) lists
what is built and what is not; status and open work go in GitHub
issues, not in `docs/`. Describe planned behaviour as planned, rather
than implying it already works.

## Code

- Care about the code you are writing and the project it goes into; do
  not just chase the goal of the task. Read
  `.agents/skills/whole-project/SKILL.md` before starting.
- Package boundaries are enforced: `tools/checks/policy.ts` lists what
  each package may depend on. Put code in the package that owns it
  ([architecture](apps/site/src/content/docs/engineering/architecture.md));
  change a policy only when the new dependency direction is intended.
- One source per rule: search for what already does it before adding a
  limit, status list, check or helper, and never copy a rule into
  another package. See `.agents/skills/one-source/SKILL.md`.
- Apps stay thin: `apps/app` calls `packages/core`, and imports
  `@werkerai/rules` for pure logic the browser and the server share
  (never a copy of a rule); `apps/worker` starts `packages/runtime`;
  `apps/site` (the public site) uses only `packages/ui` and
  `@werkerai/rules`; `apps/reels` plays `apps/app`'s pages with
  made-up data, for the site to run in an iframe
  ([reels](apps/reels/README.md)).
- The app and the public site are separate: signed-in pages go in
  `apps/app`, public pages and blog posts in `apps/site`
  ([public site](apps/site/src/content/docs/engineering/site-plan.md)).
  A page or post is a markdown file in `apps/site/src/content/`; state
  what is built, how far it has been tested and what is planned, as
  separate things.
- Docs are in `apps/site/src/content/docs/`: pages for people using
  Werker, and `engineering/` for working on its code. `docs/` holds
  only a generated glossary: after changing a doc's frontmatter or
  headings run `pnpm docs:glossary`. See
  `.agents/skills/docs/SKILL.md`.
- Docs describe; they are not rules and can be out of date. Check a
  claim against the code before relying on it or repeating it, and
  write docs as dry facts. See
  `.agents/skills/docs-not-rules/SKILL.md`.
- Postgres (`pg`) and SQL only in `packages/db`; pi-ai and the Daytona
  SDK only in `packages/connections`; Pi Durable only in
  `packages/runtime`.
- Schema changes: add a new numbered file to `packages/db/sql/`. The
  existing ones are frozen: production applies each once, by name
  ([architecture](apps/site/src/content/docs/engineering/architecture.md)).
  Follow the foreign-key rules at the top of `001_schema.sql`. Then
  run `pnpm db:schema` and commit the regenerated
  `packages/db/schema.sql`, which is never edited by hand.
- Follow the existing Svelte 5 and TypeScript patterns.
- Keep server-only code in SvelteKit server-only modules.
- Prefer derived values and event handlers for reactive UI logic.
- Import packages through their declared public exports.
- Product copy lives in `apps/app/src/lib/messaging/`, one file per
  area, re-exported by `apps/app/src/lib/messaging.ts`; the site's is
  in `apps/site/src/lib/messaging/`.
- Build web UI from the shadcn-svelte primitives in
  `packages/ui/src/components/ui/` (`@werkerai/ui/<name>`); the theme
  tokens are in `packages/ui/src/theme.css`. Add a missing one with
  `pnpm ui:add <name>`. See `.agents/skills/ui-primitives/SKILL.md`.
- Something that appears or goes and changes the layout gets a
  transition from `apps/app/src/lib/motion.ts`, so the page does not
  jump. See `.agents/skills/ui-motion/SKILL.md`.
- `/how-it-works` maps the product and the code from the registry and
  the boundary policy
  ([maps](apps/site/src/content/docs/engineering/maps.md)). After
  changing `tools/checks/policy.ts` run `pnpm docs:maps`; a new
  registry entry or run status has to be placed on a stage in
  `apps/app/src/lib/maps/process-map.ts`.
- Keep credentials and local data out of source control and logs.
- Size limits are enforced: a function is at most 100 lines, a `.ts`
  file 500, a Svelte component 400. Code already over a limit is
  listed in `tools/checks/size-baseline.json` and may only shrink;
  never add to or raise that file. Split by responsibility into
  sibling files or a folder, and put pure logic in its own file with a
  test
  ([executable checks](apps/site/src/content/docs/engineering/guardrails.md)).
- Five or more files in one folder that share a first word
  (`sandbox-*.ts`) fail the check: move them into a folder of that
  name and drop the prefix (`sandbox/types.ts`).
- Code from earlier projects is a reference for ideas, not something
  to port wholesale. Build to Werker's own design in `docs/`.

## Validation

- `pnpm check`: formatting, linting, package boundaries, Svelte, and
  TypeScript. Changes nothing.
- `pnpm format`: formats and applies lint fixes.
- `pnpm check:boundaries`: import and dependency boundaries, and size
  limits.
- `pnpm check:sizes:lower`: after shortening code that was over a
  limit, records its new size.
- `pnpm test:unit`: boundary, package, browser component, and Node
  tests.
- `pnpm test:boundaries`: checker regression tests.
- `pnpm test:packages`: package tests.
- `pnpm test:postgres`: the `*.postgres.test.ts` files, on a throwaway
  Postgres container, never the development database. See
  `.agents/skills/postgres-tests/SKILL.md`.
- `pnpm db:schema`: regenerates `packages/db/schema.sql` from the
  migrations; `--check` fails when it is out of date.
- A cheap real-model check in the running app: see
  `.agents/skills/model-tryout/SKILL.md`.

CI runs `pnpm check`, `pnpm test`, `pnpm test:postgres`,
`pnpm db:schema --check`, `pnpm build`, `pnpm docs:index` and
`pnpm docs:lint` as separate steps.

Browser tests use `*.svelte.test.ts`; Node tests use `*.test.ts`.
Every test needs an assertion. SvelteKit reserves the `+` prefix for
route files, so test filenames do not use it.

The
[architecture notes](apps/site/src/content/docs/engineering/architecture.md)
distinguish the current structure from the intended product.
[Executable checks](apps/site/src/content/docs/engineering/guardrails.md)
list exactly what the boundary checker enforces.
