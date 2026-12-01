---
name: docs
# prettier-ignore
description: Use when adding, changing or moving any Werker documentation, or after a change that makes a doc wrong, to put each fact in one page written for the right reader.
---

# Werker's docs

There is one set of docs, in `apps/site/src/content/docs/`, published
at `werker.cloud/docs`. The owner decided this on 2026-12-01, after
root `docs/` and the site's pages had drifted apart.

| Where                                     | Reader                                    |
| ----------------------------------------- | ----------------------------------------- |
| `apps/site/src/content/docs/`             | Someone using Werker or running their own |
| `apps/site/src/content/docs/engineering/` | Someone, or an agent, working on the code |
| `docs/glossary.md`                        | Anyone looking for where something is     |

`docs/glossary.md` is generated. Do not write docs in root `docs/`.
None of these is a to-do list: open work goes in
[GitHub issues](https://github.com/werker-ai/werker/issues).

## Finding one

`docs/glossary.md` lists every page, its other names and its sections.
`pnpx @wiki0/cli search "<words>"` searches them by section.

## Which page

Ask what the reader is trying to do.

- **For users:** install, connect, describe work, read a result, add a
  person, back up. Screen names, what to press, what to expect, what
  has not been tested. No file paths, table names or function names.
- **Engineering:** how a part works and why: files, tables, functions,
  rules and the reasons for them.
- **A README** says what a folder is and links to the docs.
- **A site page** (`apps/site/src/content/pages/`) is for someone
  deciding whether to use Werker.

## One fact, one page

- Where a subject has both, the user's page owns what a person sees
  and does, and the engineering page owns how and why. Link between
  them; do not repeat.
- Links are relative files, such as `../sandboxes.md` or
  `../../pages/security.md`, so they work on GitHub too. The site
  turns them into its own addresses, or GitHub's for other files.
- Before moving or renaming a page, search for its name in the whole
  repository and in issues
  (`gh issue list --state all --search "<name>.md"`). If it was
  published, add its old address to `apps/site/src/lib/moved.ts`.
- Do not change a migration in `packages/db/sql/` to fix a doc's path
  in a comment.

## Writing a page

1. Frontmatter: `title`, `description` (200 characters at most),
   `updated`, and `aliases`: what else someone might search for, such
   as `[factory, software factory]`. Search, the sidebar filter, the
   glossary and wiki0 use them. A bad field fails the build, and no
   aliases fails a test.
2. Start with `# Title`, then a sentence saying what it is about.
3. Add its slug to a group in `apps/site/src/lib/docs/groups.ts`,
   which orders the sidebar and search. A missing one fails a test.
4. Outside code, do not write `{`, `}`, `<` or `>`: mdsvex reads them
   as Svelte.
5. State what is built, how far it has been tested and what is
   planned, as separate things. Check a claim against the code.
6. Change `updated` when the facts change.
7. Run `pnpm docs:glossary`.

## Check

- `pnpm docs:index` and `pnpm docs:lint` check links.
- `pnpm --filter @werkerai/site build` fails on a link to a missing
  page or heading.
- Look at the page in Chrome (`.agents/skills/chrome-check/SKILL.md`).
