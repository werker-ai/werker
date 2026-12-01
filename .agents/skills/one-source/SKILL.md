---
name: one-source
# prettier-ignore
description: Use when adding a limit, status list, check, formatter or helper, or copying logic between packages, to keep one source per rule.
---

# One source per rule

This is the reuse part of caring about the project as a whole
(`.agents/skills/whole-project/SKILL.md`).

A rule written in two places drifts. On 2026-11-28 a sweep found three
copies of the team rules, eight copies of the active run statuses,
limits that disagreed (team name 200 in a remote, 40 in rules) and a
schedule check in web that let hour 99 through.

## Before writing it

- Search for it first: `git grep -n '<name or literal>'` across
  `packages/` and `apps/`. Check `packages/rules/src/index.ts` and
  `packages/domain/src/index.ts` for an export that already does it.
- Rules and limits live in `packages/rules` (pure, usable in the
  browser) or `packages/domain` (also usable by `db`). Never a bare
  number in a remote, a component's `maxlength` or core, and never a
  status list written out as a SQL literal.
- If a package cannot import the source, read `tools/checks/policy.ts`
  before copying. The web app was once kept from `@werkerai/rules`,
  which is how the team rules got copied into
  `apps/app/src/lib/factory/teams.ts`. Widen the policy when the
  direction is intended (then `pnpm docs:maps`), rather than copy.
- Extend what exists instead of adding a parallel copy, a wrapper or a
  pass-through re-export. Make a rules function generic if two shapes
  need it (`has_teams`, `factory_lead_of` in
  `packages/rules/src/teams/shape.ts`), or convert to the shape the
  rule takes (`board_problems` is `team_plan_problems(starter_plan())`
  in `apps/app/src/lib/factory/board/problems.ts`).
- A value only SQL can hold (a `CHECK`) stays in `packages/db/sql/`;
  tie it to the domain constant with a test like
  `packages/db/src/schema-lists.test.ts`. db builds its SQL lists from
  domain (`packages/db/src/statuses.ts`).

## Names

One name, one meaning. Today's clashes: `tool_label` (`name@version`
in rules, `server › tool` in web, now `tool_display_name`),
`most_options` (4 answers in rules, 40 menu rows in web, now
`menu_option_limit`), `text_limit` (500 and 4000 in runtime). Two
values that only happen to be equal (several 4000s) are different
rules: name each for what it limits, do not merge them.

## Report

Say how many lines the change adds and removes
(`git diff --shortstat`) and aim to remove more than it adds. If it
adds more, say why.
