---
title: Decision models plan
aliases: [classifier, jev, clef, system one, classify, decision model]
---

# Decision models plan

Planned. Werker can call a decision model, but nothing in the platform
uses one to decide. This plan puts one in the places where a narrow
judgment now costs a model turn. The plan will change.

## What is built

- `classify@1`: a JSON `state` and typed questions (choice, score or
  bool) in, probabilities out, through the `typesafe` (Jev) and
  `openai` adapters (`packages/connections/src/classify.ts`). Bound
  automatically on a tenant's first OpenAI or TypeSafe connection
  ([integrations](integrations.md)).
- Used by the scores judge ([scores](scores.md)), the generation
  check's judge ([generation check](generation-check.md)), and agents
  as `tools.classify` from a Code Mode script, which the generator is
  told in one line (`step_abilities` in
  `packages/runtime/src/run/planning.ts`).
- Not used for any decision the platform makes: choosing an agent or a
  workflow, shaping, reusing a saved agent, reading along in a room
  and the items a step lists are all model turns.

## Why

- A decision model answers in one pass, about 200 ms a call here, with
  no generated text. It suits narrow judgments over what it is given:
  route, gate, filter, label, score. It does not replace a model for
  diagnosis, writing or open-ended work.
- The saving comes when code calls it in place of a model turn. Given
  to an agent as one more tool, the agent still spends turns deciding
  to call it and reading the answer.
- Configuration decides whether it works: the same Jev gave unusable
  verdicts on the wrong evidence and sensible ones on the right
  evidence (below).
- The talks this draws on, both demos rather than measurements:
  Workday's action cards and a database function that scores every row
  against one question, ordered by score
  ([Scott Roberts, Workday](https://www.youtube.com/watch?v=5hhlNHRVxB4));
  Cloudflare's CI triage, five model calls down to one by narrowing
  tools and extracting from logs with decision and extraction models
  ([Michelle Chen, Cloudflare](https://youtu.be/cYcYfM9Mvwo?t=848)).

## What was measured

On the local development database, 2026-11-29: 408 runs from
2026-11-27 to 2026-11-29, one tenant, 322 of the finished ones factory
room turns.

- **The scores judge's verdicts are not usable yet.** 226 real
  verdicts from `typesafe/jev-latest`.
  - It judged most room turns without the request: `score_evidence`
    keeps the first 2,000 characters of the instructions
    (`packages/rules/src/score-evidence.ts:184`), and a room turn's
    request is at the end. 100 of 140 scored room turns were longer
    (median about 6,800).
  - "Result is grounded" failed 57 of 77 done runs: the evidence has
    failed tool calls but no successful output, so it cannot confirm a
    claim.
  - About one reason in ten contradicts its verdict: the reason is a
    separate question that does not see the answer (`score_questions`
    in `packages/rules/src/scores.ts`).
  - Where it agrees with hard signals: runs failing "Reported its
    problems" average 1.68 failed tool calls, passes 0.12.
- **With the right evidence the verdicts look right.** One call per
  finished run (394), given a room turn's latest message, its
  directive and the members' replies: 10.7 seconds in all, 8 at once,
  about 378,000 input tokens. In a hand-checked sample of 15, every
  done-or-not verdict was right, 4 of them between 0.52 and 0.62, and
  one outcome label of 15 was wrong. A small sample, judged by one
  person.
- **Reading along is the biggest single cost a gate could cut.** 91
  listening turns (`factory_turns.listening`): 60 stayed quiet, at
  $0.94 in all; 31 spoke.
- **Cost is not counted.** Every verdict is stored at $0: pi-ai's
  catalogue prices `jev-latest` at 0. In runs, `tools.classify` drops
  what the call spent, so it is not in the run's cost.

## The rule

When the tenant has `classify@1` bound, the platform asks it; when it
has not, the current path runs unchanged. A classifier that fails,
times out or answers nothing usable falls back to the current path. It
never fails or stops a run. Every call is metered on the run it
serves.

## Phases

Each phase ships on its own, in this order. Sizes are rough.

### 1. Foundation

Built. Metering (`usage_rows` in `packages/runtime/src/usage.ts`) was
checked in the app on 2026-11-29: a run's one `tools.classify` call
was stored as `typesafe/jev-latest`, 354 tokens in and 38 out, and its
cost shows as "Unknown". Not yet checked with a real model: room-turn
evidence (`read_turn_request` in
`packages/db/src/rooms/turn-prompts.ts`), a reason asked for each
answer (`score_questions`) and successful tool output in the evidence
(`trace.outputs`). See [scores](scores.md).

- **Meter it.** Record each in-run `classify@1` call's tokens and cost
  in `run_usage` under its model, as chat models are, so a run's cost
  and Observability include it. Reuses `ClassifyUsage` in
  `packages/connections/src/classify.ts`.
- **Evidence for room turns.** The judge sees the message the turn
  answered, the directive and the members' replies, from
  `factory_turns` and `factory_messages` rather than by parsing
  `runs.instructions`.
- **One question for verdict and reason**, or the reason asked given
  the verdict, so they cannot disagree.
- **Grounded.** Either give the judge successful tool output within
  the evidence limit, or retire the built-in definition.
- Proof: unit tests for the evidence, then a real Jev pass over the
  local runs compared with the hand-checked sample.

### 2. Reading along in rooms

Before a listening turn is queued, ask whether the message is squarely
the member's and not covered by those it addresses; queue the turn
only when it may be. Reuses `listening_prompt` and `is_quiet`
(`packages/db/src/rooms/quiet.ts`) and `factories.listen`.

- The threshold is set to keep every one of the 31 turns that spoke,
  checked against them before it is switched on.
- Proof: replay the 91 listening turns' messages; count quiet turns
  skipped and speaking turns lost.

### 3. Outcome of a turn

Label each finished run answered, delegated, quiet, blocked or failed.
Shown on the run, the runs list and the room, and filterable. Stored
with the run's scores.

### 4. Score rows

`classify_rows`: rows from a query, one question, the rows back
ordered by probability, as Workday's database function did. In the
worker, not a Postgres function: keys stay out of the database and the
tenant's RLS scope applies. First uses: runs ("which failed
silently?"), the Decisions inbox, and the items a once-per-item step
lists, filtered before `queue_batch` (`packages/db/src/batches.ts`).
Agents get it as `tools.classify` over a list.

### 5. A decide step in workflows

A step that asks one question about the step before's summary and goes
on, skips the next step or stops. Rules in
`packages/rules/src/workflow-steps.ts`, saved with the workflow's
versions like `for_each`.

### 6. Generation

Each measured with `pnpm eval:generation` before it is on by default:

- `/new`: score the request against saved workflows and agents and
  offer "run this" before generating.
- Reuse: score saved agents' roles against the task, instead of the
  generator reading the list.
- Shaping: whether the request needs questions at all.
- Tools: which connections a step is offered (`step_abilities`).

### 7. Shell gate

Ask whether a command destroys something before `shell@1` runs it;
block and say why. A classifier is a second check, never the only one:
deterministic rules stay.

### 8. Providers and bindings

pi-ai 1.5.0 already has classifier models for Cloudflare Workers AI
(Clef, Clef Flash, Clef Omni, Jev), OpenRouter, Vercel AI Gateway and
OpenCode. Add the adapters (`provider_for` in
`packages/connections/src/models.ts`) and a binding per purpose, fast
for gates and accurate for judging, with the binding screen that
[capabilities](capabilities.md) lists as not built.

## Out of scope

- Extraction models (Cloudflare's Clairic): pi-ai has no extraction
  API yet.
- Replaying a saved procedure with no model, where decision models
  would answer its conditions: it needs replay first
  ([equipment](agents-workflows-factories.md#equipment)).
- Cloudflare sandboxes and hosting the worker on Cloudflare.

## Questions

- **Price of `jev-latest`.** The catalogue says 0. Recommendation:
  store tokens and show cost as unknown while the catalogue price is
  0, rather than keep a price table of Werker's own.
- **Switching it on.** Recommendation: on by default where a
  classifier is bound, with a factory or tenant setting to turn each
  gate off, as `factories.listen` does for reading along.
