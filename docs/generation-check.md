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
  and running tests, a CSV analysis, a plain writing task, one
  impossible task (support tickets the agent cannot reach), a CSV file
  with a chart (`prime-squares-chart`), and a task missing its website
  (`broken-links-ask`). Ten more give a variety of results to look at:
  bar and area charts, a markdown table, a three-file program, a log
  report, an npm comparison with a JSON file, two workflows with
  separate stages, a task missing its notes (`meeting-notes-ask`) and
  a second impossible task (`private-sales-data`).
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
    generation also passes. So does stopping to ask for what is
    missing: nothing is connected that could answer, so the check
    stops the run and passes the case without the judge.
  - **Files** (`files`): the run's steps must keep at least that many
    files.
  - **Asking** (`answer`): a step must stop for input instead of
    guessing. The check then answers it with `answer`, the run must
    finish, and the judge sees the task with the answer.
  - **Judge controls:** before scoring, the judge is given fixed
    results it must get right (wrong answers, a refusal, made-up
    tickets, and one right answer). The report shows how many it got
    right, so a judge that drifts is visible.
- **Output:** a PASS/FAIL table, and the full results (each run's
  result, error, steps and timing) in `data/evals/` (not in Git).
  Files the runs kept, such as a chart or a CSV, are saved beside the
  report in `data/evals/generation-<time>/<case>/`.

## Checking the run page by hand

What the check cannot see, on `/runs/<id>` of these cases' runs:

- `broken-links-ask`, while it waits: the "Waiting for you" card shows
  the question; the step's card on the canvas and the status badge are
  amber. Answering continues the run from that step.
- `prime-squares-chart`: the result renders as markdown with a chart;
  the CSV shows as a table with a Download button; "Step results"
  lists each step's report.
- A result with HTML, a `javascript:` link or an image shows them as
  text or plain links; nothing runs or loads.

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
