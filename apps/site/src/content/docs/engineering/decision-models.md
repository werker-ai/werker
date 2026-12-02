---
title: Decision models
description:
  'Where Werker uses classifiers such as Jev, and how their answers
  are used.'
updated: 2026-11-30
aliases: [classifier, jev, clef, system one, classify, decision model]
---

# Decision models

Werker uses decision models (classifiers such as Jev) where one stands
in for a narrow judgment that would otherwise cost a model turn. A
workspace's classifier is the capability `classify@1`
([capabilities](capabilities.md)).

## Why

- A decision model answers in one pass, with no generated text. It
  suits narrow judgments over what it is given: route, gate, filter,
  label, score. It does not replace a model for diagnosis, writing or
  open-ended work.
- The saving comes when code calls it in place of a model turn. Given
  to an agent as one more tool, the agent still spends turns deciding
  to call it and reading the answer.
- The evidence it is given decides whether it works.

## The rule

When the workspace has `classify@1` bound, the platform asks it; when
it has not, the path without it runs. A classifier that fails, times
out or answers nothing usable falls back to that path. It never fails
or stops a run. Every call is metered on the run it serves.

## How a decision model is used

From TypeSafe's guidance (`.agents/skills/typesafe-ai/SKILL.md`).

- **The model judges; code decides.** Each question asks for one
  judgment a person could make at a glance. The decision is a truth
  table in code over the answers.
- **Code answers what it already knows.** Stored facts are read, not
  asked: whether a run failed, whether a turn was listening
  (`factory_turns.listening`), whether it stayed quiet (`is_quiet`). A
  fact is not a decision on its own.
- **Only the fields the question needs.** Unrelated fields in the
  state lower accuracy.
- **One judgment per question.** No "or" lists, and no clause added
  per failing case. One exception: "Did what was asked" keeps its
  sentence on what counts in a room.
- **0.3 to 0.7 is unsettled, except for a stored score.** A decision
  in code reads above 0.7 as yes, below 0.3 as no, and gives the band
  between its own row in the truth table. A score's verdict passes or
  fails at 0.5 and shows its probability ([scores](scores.md)).
- **A Choice comes with a companion yes/no** asking whether any option
  fits.
- **Tested on real runs before it is used:** hand-checked cases,
  including hard ones, and cases not used while tuning.

## Where it is used

- **Scores.** The judge of a workspace's questions about its runs
  ([scores](scores.md)).
- **Reading along in rooms.** A listening turn first asks whether the
  message is squarely the member's, and ends quiet below 0.3
  ([factory rooms](factory-rooms.md)).
- **Outcome of a turn.** A finished run is labelled answered,
  delegated, quiet, blocked or failed (`runs.outcome`, `label_outcome`
  in `packages/runtime/src/run/decisions/outcome.ts`, the rules in
  `packages/rules/src/decisions/run-outcome.ts`). Code labels failed
  runs, runs waiting on the person and quiet reports; the rest get two
  yes/no questions on the request and the result: did it give what was
  asked, and was it stopped by something missing, broken or not
  allowed. A run that sent an ask is delegated only when it clearly
  did not answer. Unsettled answers leave no label.
  `pnpm --filter @werkerai/worker label-outcomes` labels earlier runs.
- **Rows.** `tools.classify_rows`
  (`packages/runtime/src/tools/classify-rows.ts`,
  `packages/rules/src/classify-rows.ts`) asks one yes/no question per
  row: 8 calls at once, 1,000 rows per call, 2M input tokens per run,
  no question asked twice about the same row in a run. The rows'
  indexes and probabilities come back. It suits data where what
  matters is not in words a script can match.
- **A decide step in workflows.** A step can end with a yes/no
  question that decides what comes next
  ([decide what comes next](agents-workflows-factories.md#decide-what-comes-next)).
- **`/new` offers saved work.** While a person follows creation,
  `classify@1` is asked of each saved workflow with steps and each
  agent with a task (up to 40) whether running it would do what the
  request asks for. Code offers at most three at 0.7 and above. "Run
  this" runs the saved item on the creation's model and stops the
  creation as handed on; "Make something new" goes on and is not asked
  again (`packages/rules/src/decisions/saved-offers.ts`,
  `packages/runtime/src/run/decisions/saved-offers.ts`).
- **The generator sees only agents that may fit.** Before it plans,
  each saved agent it would be shown (up to 40) is asked whether it
  could do the work or one stage of it. Only a clear no (0.3 and
  below) is left out (`packages/rules/src/decisions/agent-fit.ts`).
- **In a run,** agents can call `tools.classify`. `step_abilities`
  (`packages/runtime/src/run/setup/planning.ts`) tells them how to
  ask.

Each call's tokens and cost are stored on the run under the
classifier's model (`usage_rows` in
`packages/runtime/src/tools/usage.ts`).

## Providers and bindings

Most decision models take TypeSafe's request shape (`state` and typed
`questions` to a `systemone` endpoint).

- **TypeSafe and OpenAI:** the first connection is bound as the
  workspace's classifier ([integrations](integrations.md)). pi-ai's
  catalogue prices `jev-latest` at 0, so its cost shows as "Unknown".
- **OpenRouter:** one key and one connection serve chat and decision
  models. Decision calls go to `/api/v1/systemone`, chat to
  `/api/v1/chat/completions`; a model sent to the other endpoint is
  refused with HTTP 400. `GET /api/v1/models` leaves decision models
  out; `?output_modalities=decisions` lists them. A new connection
  binds `typesafe/jev-1.14` when the workspace has no classifier
  (`default_classifier_model` in
  `packages/connections/src/models.ts`).
- **Choosing one:** Admin → Models has a "Decision model" row with
  every classifier the workspace's connections offer and its price per
  million input tokens. Choosing one rebinds `classify@1`.

The providers are `classify_implementations` in
`packages/connections/src/capabilities/classify.ts`.

## Sources

Both are demos rather than measurements:
[Scott Roberts, Workday](https://www.youtube.com/watch?v=5hhlNHRVxB4)
(a database function that scores every row against one question) and
[Michelle Chen, Cloudflare](https://youtu.be/cYcYfM9Mvwo?t=848) (CI
triage with decision and extraction models).
