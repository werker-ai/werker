---
name: drift-audit
# prettier-ignore
description: Use after a large feature or when asked to check Werker for drift, to find rules, limits and logic kept in more than one place, and report them before fixing.
---

# Finding drift

`.agents/skills/one-source/SKILL.md` keeps a new rule in one place;
this finds the ones that already are not. Report first, fix what the
user picks.

## What to look for

- **Comments admitting a copy**: "keep in step", "same as", "mirrors".
- **One name defined in several places**: read each, then merge (same
  rule) or rename (different things).
- **Bare limits** in remotes, core and form fields that should name a
  constant in rules or domain.
- **Status and kind lists written out** instead of taken from domain.
- **Import policy gaps** (`tools/checks/policy.ts`): a package that
  cannot import a rule's source tends to copy it.
- **Pass-throughs**: a package re-exporting what its callers can
  import directly.
- **Two ways to do one thing**: two writers, remotes or components for
  the same action.
- **SQL lists** not tied to domain by a test.

Search the whole tree yourself; a list from a previous audit is not
the current state.

## Report

file:line and a size for each. Rank copies that already differ first
(they are bugs), then ones that can drift, then naming. Say whether
merging removes lines or adds them.
