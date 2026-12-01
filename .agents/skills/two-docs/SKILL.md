---
name: two-docs
# prettier-ignore
description: Use when adding, changing or moving any Werker documentation, or after a change that makes a doc wrong, to put it in the right one of the two sets of docs and keep each fact in one place.
---

# Two sets of docs

Werker has two sets of docs, for two readers. The owner split them on
2026-12-01: `docs/` had started as a dumping ground of to-do lists,
and publishing it gave people using Werker pages of code paths.

| Set              | Where                         | Reader                                    | Read at                           |
| ---------------- | ----------------------------- | ----------------------------------------- | --------------------------------- |
| Site docs        | `apps/site/src/content/docs/` | Someone using Werker or running their own | `werker.cloud/docs`               |
| Engineering docs | `docs/`                       | Someone, or an agent, working on the code | GitHub, or `pnpx @wiki0/cli ui .` |

Neither is a to-do list. Open work goes in
[GitHub issues](https://github.com/werker-ai/werker/issues).

## Which one

Ask what the reader is trying to do.

- **Site docs:** install, connect, describe work, read a result, add a
  person, back up. Screen names, what to press, what to expect, what
  has not been tested. No file paths, table names or function names.
- **Engineering docs:** how a part works and why: files, tables,
  functions, rules and the reasons for them.
- **A README** says what a folder is and links to the docs.
- **A site page** (`apps/site/src/content/pages/`) is for someone
  deciding whether to use Werker.

A change to what a person sees or does needs the site docs. A change
to how it works needs the engineering docs. A feature often needs
both, each in its own words.

## One fact, one place

- Do not write the same steps in both. Link from the other.
- From site docs to engineering docs, use the relative path
  (`../../../../../docs/sandboxes.md`). On the site it becomes a
  GitHub link.
- From engineering docs to site docs, use
  `../apps/site/src/content/docs/self-hosting.md`.
- From site docs to a site page, use `../pages/security.md`.
- Before moving or renaming a doc, search for its name in the whole
  repository, then in issues:
  `gh issue list --state all --search "<name>.md"`. A site doc or page
  that moves needs a redirect in `apps/site/src/lib/moved.ts`.

## Writing a site doc

1. Frontmatter: `title`, `description` (200 characters at most) and
   `updated`. A bad field fails the build.
2. Start with `# Title`, then a sentence saying what it is about.
3. Add its slug to a group in `apps/site/src/lib/docs/groups.ts`,
   which orders the sidebar and search. A missing one fails a test.
4. Outside code, do not write `{`, `}`, `<` or `>`: mdsvex reads them
   as Svelte.
5. State what is built, how far it has been tested and what is
   planned, as separate things. Check a claim against the code or the
   engineering docs, not another site page.
6. Change `updated` when the facts change.

## Check

`pnpm docs:index` and `pnpm docs:lint` check links in both sets.
`pnpm --filter @werkerai/site build` fails on a site link to a missing
page or heading. Look at the page in Chrome
(`.agents/skills/chrome-check/SKILL.md`).
