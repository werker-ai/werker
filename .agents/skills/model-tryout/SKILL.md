---
name: model-tryout
# prettier-ignore
description: Use when asked to check Werker end to end with a cheap real model in the running app.
---

# Model try-out

Cheap and real: DeepSeek V4.1 Flash on Fireworks
(`accounts/fireworks/models/deepseek-v4p1-flash`). On 2026-11-28 an
agent run cost $0.006, a two-step workflow $0.006, and a factory with
a leads' room conversation about $0.10.

## Before running

- Admin → Models: read the planning model. Shaping (questions and the
  brief), a factory's team fit and change by asking run on it, not on
  the model picked on `/new`. Say which it is; do not change it
  without being asked.
- `/new` and New factory start on the model last picked in this
  browser (`apps/app/src/lib/components/composer/last-model.ts`).
  Check the picker shows DeepSeek before Start.

## One run of each

- Agent from `/new`: a one-line task with "No questions needed".
  Approve the brief; the run page should show `done` and the model in
  Details. Two attempts are normal: the first stops for the brief.
- Workflow from `/new`: two steps, both on DeepSeek, `done`.
- Factory (from `/new` or New factory on `/factories`), with a
  description that names its teams:
  - the factory page shows "Fitting the team to your brief…", then the
    fitted team without a reload;
  - the teams match what was named (each its own lead);
  - in the leads' room ("Whole factory (leads)"), one message that
    needs two leads to agree: they ask each other, the head lead posts
    one final answer to the user, the room stops within the turn limit
    (24), and "plan only" leaves `/work` empty;
  - on `/factories/<id>/team`, ask for one change, read the diff,
    Apply.

Check stored messages with read-only SQL on the dev database when the
page is unclear (`factory_messages`, `factory_turns`, `runs`). Stop a
room or run that keeps going (`/stop`, Stop run). Report cost, what
worked, what failed with file:line, and screenshot paths.
