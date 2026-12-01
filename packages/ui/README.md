# @werkerai/ui

The theme, the logo and the UI primitives that `apps/web` and
`apps/site` are built from. It depends on no other Werker package.

## What is here

- `src/theme.css`: Tailwind, the colour tokens (`:root` light, `.dark`
  dark) and the base styles. An app's stylesheet starts with
  `@import '@werkerai/ui/theme.css';`. Colours are described in
  [logo and colours](../../apps/site/src/content/docs/engineering/brand.md).
- `src/components/ui/<name>/`: primitives copied from
  [shadcn-svelte](https://shadcn-svelte.com) as owned code (MIT
  licence, in `src/components/ui/LICENSE`). Import one as
  `@werkerai/ui/<name>`, for example
  `import { Button } from '@werkerai/ui/button';`.
- `src/components/logo.svelte`: the mark and wordmark
  (`@werkerai/ui/logo`).
- `src/components/sidebar-resize/`: a sidebar edge that drags, and its
  remembered width (`@werkerai/ui/sidebar-resize`).
- `src/shortcut.ts`: shortcut labels for the platform, `⌘K` or
  `Ctrl K` (`@werkerai/ui/shortcut`).
- `src/utils.ts`: `cn` (`@werkerai/ui/utils`).
- `src/highlighter.ts` and `src/hooks/`: syntax highlighting with
  twinkleplop for the `code-block` primitive
  (`@werkerai/ui/highlighter`, `@werkerai/ui/hooks/<name>`).

## How the apps use it

There is no build step. Each app compiles these files from source in
its own build, so a change here reaches an app only when that app is
built again.

Inside this package the copied files import each other through the
`#lib/*` alias (`#lib/utils.js`), as shadcn-svelte writes them, so
they can be compared with upstream.

## Adding a primitive

`pnpm ui:add <name>` copies it here. See
[the UI primitives skill](../../.agents/skills/ui-primitives/SKILL.md).

## Checks

- `pnpm --filter @werkerai/ui check`: svelte-check.
- `pnpm --filter @werkerai/ui test:unit`: browser tests
  (`*.svelte.test.ts`).
