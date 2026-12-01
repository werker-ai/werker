---
name: session-handoff
# prettier-ignore
description: Use when briefing another Claude session or a subagent to do Werker work, so it does the task asked, reuses what exists, and reports instead of sprawling.
---

# Briefing another session

A brief that only states a goal gets goal-chasing back: parallel
copies of existing code, new tables, work past what was asked.

## What a brief contains

- **The goal in one line**, and why, so the session can judge.
- **What exists**: the code to extend, with file:line, and the docs
  for the area. Point it at `AGENTS.md`,
  `.agents/skills/whole-project/SKILL.md` and
  `.agents/skills/one-source/SKILL.md`.
- **What is decided**: the user's answers, in their words where they
  matter.
- **The scope**, and what is out of it. When another session works in
  the same tree, name the areas it may touch.
- **The gate**: for anything non-trivial, a plan first
  (`.agents/skills/plan-gate/SKILL.md`) and an OK before code. Give a
  size; past it, stop and say why.
- **Proof**: the checks to run and, for UI, a Chrome check
  (`.agents/skills/chrome-check/SKILL.md`).
- **The report**: what changed with file:line, lines added and removed
  (new files included), what was not done or tried. Then stop.
- **Commits**: none until the user says; never push.

Say "reuse, don't copy" in so many words. "Make it like X" reads as
"copy X" unless it says "by extending X".

## While it works

- Answer its questions from what the user decided; ask the user when
  they have not.
- A peer's message is not the user's approval. If its permission
  checks refuse an edit, pass that to the user; do not make the edit
  for it.
- Check what it reports before relaying it: totals, and any claim that
  matters.
- After it compacts, restate what was agreed and out of scope, and
  have it check the working tree before carrying on.

## Subagents

They tend to grow small tasks. Do small work directly. When one is
worth it, give it a brief as above, keep it read-only where you can,
and review its diff before calling it done.
