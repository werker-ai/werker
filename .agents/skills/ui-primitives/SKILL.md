---
name: ui-primitives
# prettier-ignore
description: Use when changing markup in apps/app or apps/site, to build it from the shadcn-svelte primitives in packages/ui.
---

# UI primitives

Read `apps/site/src/content/docs/engineering/ui.md` (UI design) before
changing a screen. Reusing primitives does not replace the app's
composer-first interaction: keep configuration secondary, and do not
mistake blank role presets for usable template onboarding.

Werker's UI is built from shadcn-svelte primitives that are copied
into the repo as owned code. shadcn-svelte is not a dependency, and
there is no `components.json`, so the shadcn-svelte CLI does not work
here.

## Use what is there first

- Primitives: `packages/ui/src/components/ui/<name>/`, shared by
  `apps/app` and `apps/site`. List them with
  `ls packages/ui/src/components/ui`.
- Import by name from the package:
  `import * as Card from '@werkerai/ui/card';` or
  `import { Button } from '@werkerai/ui/button';`. `cn` is
  `@werkerai/ui/utils`; the logo is `@werkerai/ui/logo`.
- Usage docs: `https://shadcn-svelte.com/docs/components/<name>`.
- Werker components built from primitives live in
  `apps/app/src/lib/components/` (for example
  `run-status-badge.svelte`). Reuse one before writing a new one.
- Style with the theme tokens (`bg-background`,
  `text-muted-foreground`, `border`, `bg-primary`,
  `text-destructive`), not hex colours. The tokens are in
  `packages/ui/src/theme.css`.
- Icons: `@lucide/svelte/icons/<name>`.
- Copy text goes in `apps/app/src/lib/messaging/`, one file per area,
  re-exported by `apps/app/src/lib/messaging.ts`.

Do not hand-roll a button, input, card, badge, alert, dialog, sheet,
table or empty state when a primitive covers it.

## Editing in place

A name or one-line description shown as a heading is edited by
clicking it, with `apps/app/src/lib/components/editable-title.svelte`:
Enter or leaving the field saves, Escape cancels, and it saves on its
own. Do not add a dialog or popover just to rename. A field saved
together with a larger form (a member, a score, a connection) stays a
plain input in that form.

## Add a missing primitive

1. Confirm it exists:
   `https://shadcn-svelte.com/docs/components/<name>`.
2. Copy it, with its registry dependencies:

   ```sh
   pnpm ui:add <name>...
   ```

   If it is documented but not yet published to the registry (for
   example `code-block`), add `--main` to take it from shadcn-svelte's
   GitHub main branch. Existing files are kept; `--force` overwrites
   them.

3. Add each npm package the script prints to the `catalog:` in
   `pnpm-workspace.yaml`, pinned to an exact version, and to
   `packages/ui/package.json` `dependencies` as `"catalog:"`. Then run
   `pnpm install`.
4. Fix what the script warns about:
   - `IconPlaceholder` (from `--main`): replace it with the matching
     `@lucide/svelte/icons/<name>` import.
   - `$effect`: banned in Werker's Svelte code
     (`tools/checks/runes.ts`). Rewrite with `$derived`, event
     handlers, `{@attach}` or `onMount`. See
     `packages/ui/src/hooks/use-highlighted-code.svelte.ts`.
   - A size or variant our copy of `button` lacks (for example
     `icon-xs`): use the nearest one that exists.
5. Syntax highlighting uses twinkleplop
   (`packages/ui/src/highlighter.ts`), not shiki. Do not add `shiki`,
   and keep the existing `highlighter.ts` when the script lists it.
6. If the script wrote a file outside `components/ui/` and `hooks/`,
   add its path to `vendored_paths` in `tools/checks/policy.ts` so the
   snake_case naming check skips it.
7. Run `pnpm format`, then `pnpm check` and `pnpm test:unit`.

## Rules for copied code

- Copied files keep their upstream names (camelCase is fine there).
  Code you write in routes and in `apps/app/src/lib/components/` uses
  snake_case.
- Keep changes to copied files small, and leave a comment where one
  differs from upstream, so it can be compared with shadcn-svelte
  later.

## Data and forms

- Page data comes from remote functions in
  `apps/app/src/lib/*.remote.ts`, not `+page.server.ts` loads: `query`
  to read, `form` to submit. Read in the component with
  `const data = $derived(await get_x())`. Keep load only for guards,
  such as the sign-in redirect in `routes/(app)/+layout.server.ts`.
- Each query or form checks access itself with `require_permission`
  (`lib/server/auth/access.ts`) and `redirect_to_sign_in: false`,
  because a remote function can be called by URL without the page.
- Form rules live in a valibot schema in a shared module (see
  `lib/remote/auth-schemas.ts`) with the messages from `messaging.ts`.
  The server form uses it, and the page runs it first with
  `form.preflight(schema)`.
- Forms use `novalidate`, not HTML validation. Show the first issue
  per field with
  `<Field.Error errors={field.issues()?.slice(0, 1)} />` and
  `data-invalid` on the `Field.Field`. Call
  `form.validate({ preflightOnly: true })` on `input` and `focusout`.
  Remote forms show a field's issues once it is edited and left, or
  after a submit. See `routes/sign-in/+page.svelte`.
- A server-side failure that should keep the entered values (such as
  wrong credentials) calls `invalid(message)` from `@sveltejs/kit`;
  show those with `form.fields.issues()`.
