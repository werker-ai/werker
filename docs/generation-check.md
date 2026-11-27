---
title: Generation quality check
aliases: [eval, evals, generation eval, quality check]
---

# Generation quality check

Werker's core bet is that workflows generated from a description are
good enough to run without editing. `pnpm eval:generation` measures
that.

## How it works

- **Cases** (`apps/worker/src/eval/cases.ts`): descriptions someone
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

## Shaping and this check

The check queues its runs without shaping (`runs.shape` false), so
they plan at once and never stop for a brief
([shaping](ui.md#shaping-on-new-2026-11-27)). No case covers the
questions, the brief or `look_up`.

The generator's brief changed on 2026-11-27 and the check was not run
again afterwards. What changed for these runs: `define_workflow` now
refuses a plan without `done` (what done means), each step is told
what done means and what was assumed, and asking is one round of at
most four questions. Cases this could move: the ones that stop to ask
(`broken-links-ask`, `meeting-notes-ask`, `setup-slack`), the
impossible ones that may refuse at generation (support tickets,
`private-sales-data`), and the plan cases (`plan-*`), which read the
saved plan.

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
(`run_files` in the report), so that check fails on them: run
`pnpm eval:generation` again first. It is not part of `pnpm test` or
CI.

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

## Sandbox image check

`pnpm eval:images` (`apps/worker/src/eval/images.ts`, added
2026-11-26) checks that work which depends on what is installed gets a
[sandbox image](sandboxes.md#images) that has it. A worker must be
running, with a sandbox provider and the listed images probed. Options
as for `eval:generation` (`--tenant`, `--model`, `--only`,
`--timeout-min`). It calls no judge.

- **Cases** (`apps/worker/src/eval/images/cases.ts`): six
  descriptions. `lighthouse-word-chart` is the run that started this
  (it failed on 2026-11-25 with only `node:22-alpine` listed). Four
  name what they use (`pandas`, `matplotlib`, `numpy`), one is Node
  work for the default image, and two ask for separate stages.
- **A case passes** when its run finishes; its plan's image is one a
  probe found to have what the case uses (a word listed after "Not
  installed" does not count); the audit log's `sandbox.created` event
  names that same image; and the run kept the files and gave the
  values the case lists. A case is skipped when no listed image has
  what it uses.
- **Second run:** each case that passed is run again as the agent or
  workflow its plan was saved as, with no planning. Its sandbox must
  start from the image the first run's plan picked. Not done when the
  plan reused an agent saved before the run: running that agent again
  runs its own earlier task.
- **Factory** (`factory-data-team`): a factory is created with a brief
  that names Python with pandas, and its team is written from the
  brief. The member with the shell must be given an image found to
  have pandas, its turn's sandbox must start from that image, and the
  lead must report the number the analyst worked out (`RESULT=42925`).
  The factory is kept for inspection.

Results on 2026-11-26 on Docker Cloud Sandboxes with `gpt-5.6-luna`,
images `node:22-alpine` (default), `python:3.13-slim` and
`continuumio/anaconda3:latest`. Report files are in `data/evals/`
(`images-*.json`).

What is about images held every time it was checked:

| Checked                                                      | Result   |
| ------------------------------------------------------------ | -------- |
| Plan picked an image found to have what the case uses        | 10 of 10 |
| Sandbox started from the image the plan picked               | 12 of 12 |
| Second run of a workflow the plan created, on the same image | 3 of 3   |
| Second run of an agent the plan created, on the same image   | 1 of 1   |
| Factory member with the shell given an image with pandas     | 2 of 2   |
| That member's turn started its sandbox from its image        | 2 of 2   |

The Python cases all got `continuumio/anaconda3:latest`, and
`node-fibonacci` the default. `python:3.13-slim` was never picked: its
probe says it has no numpy, pandas or matplotlib.

Cases passed, per run of the command:

- **Six cases, before `numpy-eigenvalues` was added: 4 of 6.**
  `pandas-orders` and `matplotlib-parabola` did not pass because the
  check ran a second run for an agent the plan had reused, and
  expected this plan's image. A fault of the check, since fixed.
- **`--only numpy`: 1 of 1.**
- **All seven cases: 5 of 7.** `lighthouse-word-chart`: its first step
  made 167 tool calls adjusting the story to exactly 150 words by two
  counting rules its plan had set, and was stopped by hand after 13
  minutes. `node-fibonacci`: the script ran and the run verified its
  output, but the result gave the output as `NaN`.

Neither failure of the last run is about images. Nothing limits how
many tool calls one step makes.

**Daytona, the same day: 7 of 7**, with the same three images. Every
Python case got `continuumio/anaconda3:latest`, both workflows kept it
on their second run, and the factory's analyst was given it and used
it. Two runs before that one were started while the images were still
being probed on Daytona and showed three faults of the check, since
fixed:

- It read the image list once, at its start. With
  `continuumio/anaconda3:latest` not yet probed, plans were offered
  only the other two images, and the factory, set up after the probe
  finished, was then judged against the stale list. The check now
  waits until no probe is due.
- It took `python:3.13-slim` to have pandas, because its probe line
  said "no numpy, pandas or matplotlib" before "Not installed". A
  probe line now names what is missing only after "Not installed".
- `lighthouse-word-chart` required a PNG. On `python:3.13-slim` the
  plan drew the chart as an SVG with Python's standard library, which
  is right for that image. An SVG now passes.

Not run: Docker with gVisor, and several runs per case.

`lighthouse-word-chart` also ran twice through
`pnpm eval:generation --only word-frequency-pipeline` before this
check existed. The first failed, for a reason that is not about images
either: a step gave up after two Code Mode scripts with a JavaScript
syntax error, from a shell command quoted inside a string. The shell
tool's description now tells agents to write such a command as a
`String.raw` template literal, and to correct a script that fails with
a SyntaxError. The second, and the first run of this check, passed
with the chart drawn by matplotlib.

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
