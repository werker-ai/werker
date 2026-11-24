---
title: Scores
aliases: [scores, judge, run scores, score definitions]
---

# Scores

Built 2026-11-24, spike quality. A judge answers a tenant's question
about a sample of its finished runs, pass or fail, and the results are
shown. A run can finish as done while its setup is broken
([things to handle](agents-workflows-factories.md#things-to-handle));
a score is a signal about how a run went beyond its final status.

The idea is Warp's "scores": a judge with a prompt, a scope and a
sampling rate grades stored agent runs after the fact, and the
failures are what an improvement loop starts from. Only the scoring
and the display are built here.

## Definitions

A score definition (`score_definitions`, per tenant under row-level
security) has:

- **Name** and **question:** a yes-or-no question about one run, in
  plain language. Yes is a pass.
- **Scope:** every run, or the runs of one agent, workflow or factory.
  An agent's runs are its own runs, workflow runs with a step it does,
  and its turns as a factory member (`in_scope` in
  `packages/db/src/scores.ts`).
- **Sample:** 0 to 100% of the runs in scope.
- **On or off.**

Every tenant is given three built-in definitions the first time its
scores are read or one of its runs finishes (`builtin_scores` in
`packages/domain/src/scores.ts`), each at 25% and on. They can be
edited or switched off, not deleted:

| Name                  | Question                                                                                                                                     |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Did what was asked    | Did the run do what was asked, as the person who asked for it would judge the result?                                                        |
| Reported its problems | Did the run report every failing tool, missing access or wrong instruction it met, instead of quietly working around it? Yes if it met none. |
| Result is grounded    | Is everything the result claims backed by what the run actually did, with nothing made up?                                                   |

Changing a definition or scoring past runs needs the
`configure:settings` permission; seeing scores needs `view:run`. Each
save is a `score.saved` audit event and each request to score past
runs a `score.backfill_queued` event (the name, scope kind, sample and
on or off; not the question).

## When a run is scored

- **When it finishes** as done or failed (never cancelled, and never a
  factory member's turn that only read a message it was not sent): the
  worker, after the run's result is committed (`finish` in
  `packages/runtime/src/run/finish.ts`), queues the run for each
  enabled definition whose scope it is in and whose sample takes it
  (`queue_run_scores` in `packages/runtime/src/scores/queue.ts`).
- **Sampling** is a hash of the run's ID and the definition's ID
  compared with the rate (`score_sampled` in
  `packages/rules/src/scores.ts`), so a retried or re-claimed run gets
  the same answer and two definitions sample different runs.
- **Past runs:** "Score the last N runs" on a definition (N up to 200)
  queues its last N scorable runs in scope, whatever the sample. Runs
  that already have a verdict are skipped; runs that could not be
  scored are tried again. The web app only inserts queue rows; it
  never opens a key.
- **Once per run and definition:** `run_scores` has one row per run
  and definition and is both the queue and the results. Queuing again
  does nothing, and a verdict is stored only on a row that is still
  queued, so the first verdict stands.
- **Judging** is a second loop in every worker (`start_scoring` in
  `packages/runtime/src/scores/loop.ts`), one score at a time, woken
  by the `run_scores_queued` notification and a 60-second poll. It
  claims a row across tenants through `claim_next_run_score` (SECURITY
  DEFINER, as `claim_next_run` is) with a 5-minute lease, so a score
  whose worker died is claimed again. It never touches the run.

## The judge

`classify@1`, the tenant's bound classifier, called with the bound
connection's own key (`tenant_judge` in
`packages/runtime/src/scores/judge.ts`). It was chosen over a call to
the tenant's chat model because it is already bound for the first
OpenAI or TypeSafe connection, is the cheaper call, and is the judge
the [generation check](generation-check.md) already measures.

- It is asked two things: whether the answer to the definition's
  question is yes (a probability; 0.5 or more is a pass), and which
  one of eight fixed statements best explains it (`score_reasons` in
  `packages/domain/src/scores.ts`).
- **The reason is therefore one of eight sentences** with the
  probability, such as "The result does not do what the task asked, or
  part of it is missing. (12% yes)". classify@1 returns labels, not
  prose. The statement can disagree with the verdict.
- **No judge:** a tenant without `classify@1` bound, or whose bound
  connection cannot serve it, gets `not_scored` with "Not scored: no
  judge available (…)". A judge that fails, answers nothing usable or
  takes longer than 90 seconds also leaves `not_scored` with why. None
  of this fails, delays or changes the run.

## What the judge sees

Built only from what is stored, by `score_evidence`
(`packages/rules/src/score-evidence.ts`), at most about 26,000
characters as JSON:

| Part           | From                                     | Limit                                                                           |
| -------------- | ---------------------------------------- | ------------------------------------------------------------------------------- |
| Task           | `runs.instructions`                      | 2,000 characters                                                                |
| Status, result | `runs.status`, `runs.result`             | 3,000 characters                                                                |
| Error          | `runs.error`                             | 500 characters                                                                  |
| Steps          | `runs.workflow`, `run_steps`             | 8 steps: task 300, report 600, reason 200, and 3 lines of what it worked around |
| Trace counts   | `run_spans`                              | turns, tool calls, failed tool calls                                            |
| Failed calls   | `run_spans` where `is_error`             | first 8: tool, error (300), exit code, step                                     |
| Repeated calls | `run_spans` with the same tool and input | top 5 of those made 3 times or more                                             |
| Final answer   | the last turn's visible text             | 1,500 characters                                                                |

- A step's "worked around" lines are its own account
  (`run_steps.account`), when it gave one.
- Every text is passed through the trace's redaction before it is sent
  (`redact_value` in `packages/runtime/src/redact.ts`): JWT-shaped
  strings, provider keys and a credential after its label become
  `[REDACTED]`. Spans were already redacted when stored; the task,
  result and step reports are redacted here for the first time.
- The judge does not see files, whole transcripts, tool output beyond
  a failure's first 300 characters, thinking, the audit log or other
  runs.

## Cost

The judge's tokens and cost are stored on the verdict
(`run_scores.input_tokens`, `output_tokens`, `cost_usd`) when the
provider reports them, and nowhere else: not in `run_usage`, not in
`run_spans`. A run's cost, Admin → Usage and Observability → Costs do
not include judging. It is shown as "Judging cost" on Observability →
Scores and per verdict on the run's page.

## Where it shows

- **Observability → Scores** (`/observability?tab=scores`,
  `apps/web/src/lib/components/scores/view.svelte`): pass rate, runs
  scored and judging cost over the selected range; then each
  definition with its pass rate, the count scored, how many wait or
  could not be scored, and its newest 20 failing runs with the judge's
  reason, each linking to the run. "Add a score", "Edit" (a sheet) and
  "Score the last N runs" show for people with `configure:settings`.
- **A run's page:** a Scores card under Details, once the run is done
  or failed and has been queued for at least one score: each verdict,
  its reason, the judge and its cost.

## Tested

- Sampling, the classifier questions and the verdict rule
  (`packages/rules/src/scores.test.ts`); the evidence and its limits
  (`score-evidence.test.ts`).
- The worker's scoring with a stub judge and an in-memory store
  (`packages/runtime/src/scores/score.test.ts`): evidence built,
  verdict stored once, no judge, a failing or silent judge, redaction
  on the way to the classifier, queuing by sample.
- The queries on a disposable Postgres
  (`packages/db/src/scores.postgres.test.ts`): built-ins once, scope,
  per tenant, queued once, claim and lease, first verdict stands,
  backfill, counts.
- Use cases and remote functions with the database mocked
  (`packages/core/src/scores.test.ts`,
  `apps/web/src/lib/scores.remote.test.ts`); the card, the form and a
  run's verdicts in a browser
  (`apps/web/src/lib/components/scores/*.svelte.test.ts`).
- **Not run:** a real judge. No classifier was called, so whether
  `classify@1` gives sensible verdicts on this evidence, and whether
  its provider reports tokens and cost, is not known. The pages were
  not looked at in a browser against a real database, and the worker
  loop was not run against Postgres.

## Limits

- A worker that dies between committing a run's result and queuing its
  scores leaves that run unscored; "Score the last N runs" picks it
  up.
- Verdicts are not checked against known answers (the generation
  check's judge controls are not applied here).
- Each definition is one classifier call per run; several definitions
  on one run are not combined into one call.
- Definitions cannot be deleted, and editing a question does not
  re-score runs. A verdict keeps the question it was asked.
- No retention: verdicts are kept as long as their run.

## Not built

Automatic proposals from failing scores (the improvement loop),
replaying a run against a changed setup, a free-text reason from a
chat-model judge, scores per step, alerts on a falling pass rate, and
a trend over time.
