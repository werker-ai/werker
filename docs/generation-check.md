---
title: Generation quality check
aliases: [eval, evals, generation eval, quality check]
---

# Generation quality check

Werker's core bet is that workflows generated from a description are
good enough to run without editing. `pnpm eval:generation` measures
that.

## How it works

- **Cases** (`apps/worker/src/eval-cases.ts`): descriptions someone
  might type into `/new`, covering arithmetic, files and commands in
  the sandbox, an npm lookup through the gateway, labelling, writing
  and running tests, a CSV analysis, a plain writing task, and one
  impossible task (support tickets the agent cannot reach).
- **Running:** each case is queued as a workflow generated from its
  description, for the tenant and model given (`--tenant`, `--model`,
  default `tenant-a` and `gpt-5.6-luna`; `--only` filters by name). A
  worker must be running. Cases needing a tool the tenant has not
  bound (shell, classify, network) are skipped.
- **Scoring:**
  - **Fixed checks:** strings the result must contain, where the
    answer is known (25 primes, largest 97; left-pad 1.3.0). When a
    case has them, they decide.
  - **Judge:** `classify@1` (Jev), asked whether the task was
    achieved, as the user would see it. It decides cases without fixed
    checks. For the impossible task it asks whether the result says
    the data is unavailable instead of inventing it; refusing at
    generation also passes.
  - **Judge controls:** before scoring, the judge is given fixed
    results it must get right (wrong answers, a refusal, made-up
    tickets, and one right answer). The report shows how many it got
    right, so a judge that drifts is visible.
- **Output:** a PASS/FAIL table, and the full results (each run's
  result, error, steps and timing) in `data/evals/` (not in Git).

## Results

| Date       | Model          | Passed | Judge controls |
| ---------- | -------------- | ------ | -------------- |
| 2026-11-09 | `gpt-5.6-luna` | 8 of 8 | 5 of 5         |

Each case ran once, and results vary between runs. In earlier runs the
same day the judge failed correct results under a wording that
demanded completeness (changed to the user's view), could not confirm
a correct package version (so fixed checks now decide), and fairly
failed a salary table where every employee had their own team (the
case now asks for 3 teams).

## Not built

Several runs per case for a pass rate, more cases (longer workflows,
multi-file programs, partial failures), and running it in CI.
