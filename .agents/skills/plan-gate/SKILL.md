---
name: plan-gate
# prettier-ignore
description: Use when about to build anything non-trivial in Werker (a new table, package, route or feature, or about 200 lines or more), to agree a short plan with the user first.
---

# Plan, then build

Direction is agreed before code. A plan read in a minute is cheaper
than a rewrite. Do the reading in
`.agents/skills/whole-project/SKILL.md` before writing the plan.

## When

A new table or column, a new package dependency, a new route or page,
a new kind of run, removing a feature, or about 200 lines or more.
Small fixes go straight ahead.

## What the plan says

1. **Reused**: the existing code, tables and routes it builds on.
2. **New**: what is added, and why nothing existing does it. A new
   table needs a reason the user agrees with; never one for a single
   row.
3. **Schema**: what changes, and what happens to existing rows.
4. **Removed**: what goes, so the change can remove more than it adds.
5. **Out of scope** for this pass.
6. **Size and order**: files and lines, tests included.
7. **Proof**: tests, a Chrome check, and a real-model check if it runs
   models (`.agents/skills/model-tryout/SKILL.md`).
8. **Questions**, each with a recommendation.

One screen. Then wait for an OK.

## While building

- Build what was agreed, end to end, not slices left for later.
- If it runs well past the plan, or something unexpected turns up,
  stop and say so.
- Asked why something was done, answer directly: what was decided and
  why, or that it was a mistake.
