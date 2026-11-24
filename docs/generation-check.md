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
  worker must be running. A case names the abilities it needs by their
  [registry](registry.md) id (`shell`, `classify`, `web` for the
  sandbox's network); it is skipped when the tenant's runs lack one.
- **Plan cases:** a case with `plan` (`plan-*`) is decided by the plan
  the generator saved: the schedule's fields, and the
  [registry](registry.md) ids it must list under needs and
  unsupported. The check then stops the run and removes the schedule.
  Four cases: weekly work, one-off work, the pricing monitor (daily,
  web, no delivery) and an event trigger (not built). 4 of 4 passed
  once on 2026-11-23 with `gpt-5.6-luna`.
- **Setup cases:** a case with `setup` (`setup-slack`) is decided by
  creation stopping before it saves anything, with each listed ability
  not ready (`runs.pause.setup`). The check then stops the run. Passed
  once on 2026-11-23 with `gpt-5.6-luna`, in a tenant with no Slack
  connection.
- **Web cases:** `web-page-title` reads a page and
  `web-search-homepage` searches, through a connected web service or
  the sandbox's network; each is skipped when the tenant has neither.
  Both passed once on 2026-11-23 through connected services.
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

## Rendering check

`pnpm eval:rendering` renders each finished run's result from the
newest report in `data/evals/` with the run page's markdown component,
in a browser (Vitest browser mode,
`apps/web/src/lib/components/markdown/markdown.svelte.eval.ts`). It
calls no model and needs no worker. Per run it checks:

- every directive in the result is a registered one (others show as
  source text);
- every file shown with `::file[<path>]` or a ` ```file ` block is a
  file the run kept;
- every ` ```chart ` block can be drawn.

Across the report it checks that at least one run that kept files
shows one with a `::file` directive, which is what the step prompt
asks for. Reports saved before 2026-11-24 have no file list
(`run_files`), so that check fails on them: run `pnpm eval:generation`
again first. It is not part of `pnpm test` or CI.

## Factory coverage

The same `pnpm eval:generation` command also runs five model-only
factory cases through the public core API, Postgres queue and real
worker/runtime:

- `factory-delegation`: the lead asks a specialist for arithmetic with
  `ask_members`; check the specialist's reply, a distinct lead
  follow-up turn and the final reply published in the room.
- `factory-delegated-qa`: the specialist asks two separate questions.
  Each pause must appear in Decisions with the right factory, thread
  and pause generation before the eval answers it. Both answers must
  survive in the specialist's and lead's final results.
- `factory-thread-context`: give a specialist a fresh codename, then
  send a new message asking the lead to have it recalled. The second
  request does not repeat the codename, so the result depends on the
  room's earlier messages.
- `factory-room`: a lead and two specialists, each with its own
  codeword. First the user addresses both specialists and each must
  reply for itself. Then the lead must ask both in one `ask_members`
  call and report both codewords after both have replied.
- `factory-listening`: with reading along switched on, all three
  members join a room, then the user addresses only the lead. Both
  specialists must be given the message and post nothing.

The first four cases switch reading along off, so the turns they check
are only the ones addressed.

Run just the factory cases, or one case, with the existing filter:

```sh
pnpm eval:generation --only factory --model gpt-4o-mini
pnpm eval:generation --only factory-delegated-qa --timeout-min 5
```

Use a model available to the tenant. A worker and the current database
schema must be running. These cases need no sandbox or classifier; a
factory-only selection skips judge controls. Model calls incur normal
provider usage.

Each case creates a fresh factory from the lead/member presets. Exact
result checks also require evidence of the actual delegated run and
follow-up: a lead simply printing the right answer cannot pass. The
Q&A answers and codename are unique to each invocation and recorded in
the report. Tests of the eval scorer use synthetic state transitions;
the command itself always uses real runs.

`--timeout-min` is a per-factory-case deadline across its phases.
Unexpected questions, missing inbox entries, rejected answers, failed
runs, wrong results and missing delegation fail the case. On failure
or timeout the eval cancels only that thread's active runs, including
any follow-up queued by cancellation. Factories, threads and finished
runs remain available for inspection.

Factory evidence is saved as `factory_outcomes` in the same
`data/evals/generation-<time>.json` report: factory/thread IDs, run
statuses and results, questions and answers, messages and fixed-check
verdicts. Failed selected cases produce a nonzero exit status. Live
sandbox execution and browser rendering are not covered by these
model-only cases.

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
