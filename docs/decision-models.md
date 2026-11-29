---
title: Decision models plan
aliases: [classifier, jev, clef, system one, classify, decision model]
---

# Decision models plan

Werker uses decision models (classifiers such as Jev) wherever one
stands in for a narrow judgment that would otherwise cost a model
turn. Phases 1 to 6 and 8 are built; 7 was dropped. Each phase below
says what is built, what was measured and what is not done.

## Where this stands

As of 2026-11-29.

| Phase                         | Status                                          |
| ----------------------------- | ----------------------------------------------- |
| 1. Foundation                 | Built: metering, the scores judge rebuilt       |
| 2. Reading along in rooms     | Built, checked in a live room                   |
| 3. Outcome of a turn          | Built, backfilled on the dev database           |
| 4. Score rows                 | Built (`tools.classify_rows`); saving not shown |
| 5. A decide step in workflows | Built, run both ways                            |
| 6. Generation                 | Parts 1 and 2 built; 3 and 4 not built          |
| 7. Shell gate                 | Dropped; gateway rules instead                  |
| 8. Providers and bindings     | OpenRouter built; the others not yet            |

Next: other providers (phase 8). The classifier adapters derived from
pi-ai's catalogue rather than listed by hand; Cloudflare Workers AI,
Vercel AI Gateway, OpenCode and a llama.cpp endpoint; a classifier
connection check for each; each model re-run on the outcome and
saved-work checks before it is offered as a default, since thresholds
and wording were tuned on Jev only.

`tools.classify_rows` showed no saving on 300 short rows or on 5,000
long tickets (phase 4): in the large test both runs filtered the data
with code before any model read it. It stays as a tool agents may use,
with no further work. Not run: data where only reading can find the
rows, with no words a script can match.

Not pursued, with reasons in their phases: a score question in
`tools.classify_rows` or the read-along check (it already keeps every
turn that should speak), the shaping question (phase 6, part 3),
narrowing tools (phase 6, part 4) and the shell gate (phase 7).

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

## How a decision model is used

From TypeSafe's guidance (`.agents/skills/typesafe-ai/SKILL.md` and
the live docs it links), and from what the scores judge got wrong.
Every phase follows these.

- **The model judges; code decides.** Each question asks for one
  judgment a person could make at a glance. The decision is a truth
  table in code over the answers. A question that asks the model to
  decide ("Did the run do what was asked?") is split into the
  judgments it depends on.
- **Code answers what it already knows.** Stored facts are read, not
  asked: whether a turn was listening (`factory_turns.listening`),
  whether it stayed quiet (`is_quiet`), whether it called a tool. With
  those facts and two yes/no questions ("does the result give what was
  asked?", "does it only say the work is pending?") in a table, 8 of
  the 10 and 19 of the 25 were right. Its two misses on turns that
  should fail both came from one fact read as a decision: a turn that
  sent an ask to members passed even when it was not asked to
  coordinate.
- **Only the fields the question needs.** Unrelated fields in the
  state lower accuracy. "Did what was asked", same question, measured
  2026-11-29 with Jev: 10 hand-checked room turns, 6 right with the
  judge's full evidence and 7 with only the request, status, result
  and error; 25 runs where the ways disagreed, labelled afterwards, 7
  and 13; 30 runs drawn at random and labelled first, 24 and 26.
- **Code answers what it already knows.** Stored facts are read, not
  asked: whether a run failed, whether a turn was listening
  (`factory_turns.listening`) and stayed quiet (`is_quiet`). In the 30
  random runs these settled 7, all right, with no call. A fact is not
  a decision on its own: passing every turn that sent an ask to
  members also passed the two turns that sent one when they had been
  asked for something themselves, and a yes/no question on whether the
  request asked it to coordinate did not separate them. Two yes/no
  questions in place of the one ("does the result give what was
  asked?", "does it only say the work is pending?") did no better than
  the one on the same lean state (25 against 26 of the 30).
- **One judgment per question.** No "or" lists, and no clause added
  per failing case. One measured exception: "Did what was asked" keeps
  its sentence on what counts in a room (staying quiet when told,
  handing on when asked to coordinate, not only saying work is
  pending). With code deciding failed runs and quiet listening turns,
  on 30 random and 6 known-bad runs it got 32 of 36 right and caught 8
  of 8 that should fail; without the sentence, 28 and 6, missing two
  turns that only said the work was coming (2026-11-29).
- **0.3 to 0.7 is unsettled, except for a stored score.** A decision
  in code (a gate, routing, the later phases) reads above 0.7 as yes,
  below 0.3 as no, and gives the band between its own row in the truth
  table, not a forced pass or fail. A score's verdict passes or fails
  at 0.5 and shows its probability: a third to a half of verdicts fall
  in the band, and storing them as unsettled dropped right verdicts as
  often as wrong ones ([scores](scores.md)).
- **A Choice comes with a companion yes/no** asking whether any option
  fits.
- **Tested on real runs before it is used:** hand-checked cases,
  including hard ones, and cases not used while tuning.

## Phases

Each phase ships on its own, in this order. Sizes are rough.

### 1. Foundation

Built. Metering (`usage_rows` in `packages/runtime/src/usage.ts`) was
checked in the app on 2026-11-29: a run's one `tools.classify` call
was stored as `typesafe/jev-latest`, 354 tokens in and 38 out, and its
cost shows as "Unknown". A read-only re-judge of 181 local runs with
Jev, 2026-11-29: a reason contradicted its verdict 1 time in 181 for
"Did what was asked" (7 in 79 before), room turns passed 34 of 59
where they passed 25, and 4 of 10 hand-checked good room turns still
failed. Successful tool output did not rescue "Result is grounded"
(107 of 172 finished runs failed), so it was retired as a built-in.
About a third to a half of verdicts fall between 0.3 and 0.7; they are
still passed or failed at 0.5. See [scores](scores.md).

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
  the evidence limit, or retire the built-in definition. Both done:
  the output is in the evidence, and the built-in is retired.
- Proof: unit tests for the evidence, then a real Jev pass over the
  local runs compared with the hand-checked sample.

Still to do in this phase:

- **The judge built as above.** Each definition gets only the evidence
  it needs: "Did what was asked" the request, status, result and
  error; "Reported its problems" the steps and trace. Room turns are
  decided in code from stored facts and two or three yes/no judgments.
  Being measured read-only first: lean evidence alone, then the truth
  table version. Tenants' own definitions: lean by default, with an
  opt-in to include what the run did (a new column, not yet agreed).
- **Agents told how to ask.** Done: `step_abilities`
  (`packages/runtime/src/run/planning.ts`) tells agents to ask one
  judgment per question, send only the fields it needs, decide in
  their script, and read 0.3 to 0.7 as unsettled. Not yet measured on
  generated agents.
- **Re-score the database once.** Done on the local database,
  2026-11-29: every scorable run judged again for the two active
  built-ins. "Did what was asked": on the 79 runs scored before, 38
  passed and now 53; reasons contradicting the verdict, 7 of 79 before
  and 3 of 228 after. "Reported its problems": 44 of 69 both times,
  but 11 fails give "The run met a problem and reported it", a reason
  for yes: none of its fixed reasons fits a run that reported only
  some of its problems.

### 2. Reading along in rooms

Built 2026-11-29, on wherever `classify@1` is bound
([factory rooms](factory-rooms.md)): the listening run asks before it
sets anything up, and ends quiet below 0.3. Replayed over the 91 local
listening turns: it would skip 19 (39 below 0.5; 55 if "the addressed
members can cover it" above 0.7 also skips). None of the 91 spoke: the
23 that posted a message posted "exactly (quiet)", before `is_quiet`
read that as quiet, so the replay cannot show a lost turn. Ten written
messages that were squarely a listener's (real members and
responsibilities, addressed to someone else) were all kept, the lowest
at 0.92. Not yet tried in a real room.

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
Shown on the run, the runs list and the room, and filterable.

Built 2026-11-29 (`runs.outcome`, `label_outcome` in
`packages/runtime/src/run/outcome.ts`, the rules in
`packages/rules/src/run-outcome.ts`). Code labels failed runs, runs
waiting on the person (blocked, set when the run pauses) and quiet
reports; the rest of the done runs get two yes/no questions on the
request and the result: did it give what was asked, and was it stopped
by something missing, broken or not allowed. A run that sent an ask is
delegated only when it clearly did not answer. Unsettled answers leave
no label. Labelled when a run stops;
`pnpm --filter @werkerai/worker label-outcomes` labels earlier runs.
Checked on 49 runs labelled first (33 local, 16 written for the thin
labels): 38 right, 1 wrong, 10 unlabelled; reading every ask as
delegated got 36 right and 6 wrong.

### 4. Score rows

Built 2026-11-29, the first part: `tools.classify_rows`
(`packages/runtime/src/classify-rows.ts`, the pure parts in
`packages/rules/src/classify-rows.ts`), given with `classify@1`'s
binding (`with: 'classify'` in the tool registry). One yes/no question
per row, 8 calls at once, 1,000 rows per call, 2M input tokens per
run, no question asked twice about the same row in a run; the rows'
indexes and probabilities come back, and the spend is on the
classifier's model. The step prompt says when to use it, and to take
the ranking it needs from `order` and `limit`. A fair test,
2026-11-29: 300 short support messages (about 7,000 tokens) decoded
into `/work`, so the agent did not write them, with labels written
first; the same task and model with and without the tool. Without it
the run did as well, 10 of 10 needing action today, in 6 model turns
against 15, at about the same cost ($0.026 of chat model each, plus
$0.009 of classifier at $0.042/M with it): the model read every row.
The tool scored the 300 in 8 seconds; its extra turns went on
re-ranking the finalists by hand. Data too large to read, 2026-11-29:
5,000 long support tickets (about 1.9 MB, some 480k tokens) written
into `/work` by a seeded script the task carried, 30 needing action
today among routine questions and the same near misses, labels written
first; DeepSeek V4.1 Flash both times. Without the tool, 10 of 10 in
25 turns and 262 s, $0.056 of chat model (63k input, 487k read from
cache); with it, 10 of 10 in 32 turns and 300 s, $0.057 of chat model
(57k input, 649k from cache), plus 96k Jev tokens ($0.004 at $0.042/M;
24k of them `classify_rows`, the rest the run's other classifier
calls). Neither run read the file into the model: both filtered it
with code first, and with the tool the agent scored only the
candidates its filter kept. So no saving here either. Every pressing
ticket carried words a filter finds; the tool should pay off only when
what matters is not in words a script can match. Werker's own records
and the one-query front end are not built.

Code Mode for queries: an agent builds, on the fly, a query over data
it has and asks a decision model about every row, and gets back only
the rows that matter, with their scores. The rows never pass through
the model's context. This is the use of Workday's demo, a `SELECT`
with a Jev function in it ordered by score
([slide at 9:36](https://youtu.be/5hhlNHRVxB4?t=576)), not its form.

- **`tools.classify_rows`, in the worker.** Rows, one question per row
  field, an order and a limit in; the top rows and their probabilities
  out. The worker runs the calls at once up to a cap, stops at a cost
  or row limit, keeps repeated questions from being asked twice in a
  run, and meters every call as in phase 1. It extends `classify@1`'s
  binding, not a new provider path.
- **The query runs where the data is.** Data the run made or fetched
  is in its sandbox: a Code Mode script queries it there through
  `tools.shell` (with a query tool the sandbox image has, over a CSV
  or JSON file in `/work`), passes the rows to `tools.classify_rows`,
  and can join the scores back in a second query. The sandbox needs no
  key.
- **Werker's own records** (runs, the Decisions inbox, the items a
  once-per-item step lists) through fixed, tenant-scoped reads in the
  worker, not SQL written by the agent against Postgres. The items can
  be filtered before `queue_batch` (`packages/db/src/batches.ts`).
- **The step prompt** tells agents when to reach for it: a judgment
  over many items that would otherwise be read one by one
  (`step_abilities` in `packages/runtime/src/run/planning.ts`).

Then, on top: the agent writes one query with the question in it, as
in the demo, and Werker splits it into the steps above: the query
where the data is, the decision-model calls in the worker. The model
function does not run inside the query engine itself. In the sandbox
it would need the key by reference, which only the gateway gives, and
Daytona and Docker Cloud Sandboxes do not have it
([sandboxes](sandboxes.md#network-and-key-references-the-gateway)). In
the worker it would run a query an agent wrote in the worker process,
which [sandboxes](sandboxes.md#every-run-gets-its-own-sandbox) rules
out for code a run generates.

### 5. A decide step in workflows

Built. A step can end with "Then decide what comes next": a yes/no
question about its result, written in the builder with what yes and no
mean, and for each answer go on, skip the next step or stop the run as
done. Code decides: 0.7 and above is yes, 0.3 and below is no; the
band between, no classifier, or a failed or timed-out call goes on, so
a question never makes a run worse. Not on the last step or a for_each
step; before a for_each step it can only go on or stop. Details in
[workflows](agents-workflows-factories.md#decide-what-comes-next).

Tried on Honeybee Haiku in the local app, 2026-11-29, asking about
step 1's three facts. "Does it list three facts about honeybees?" (yes
stops): yes at 0.99, the run stopped done without the haiku. "Does it
mention wasps?" (no goes on): no at 0.03, the haiku was written. Each
run's classifier calls (the question and the outcome label) are on its
usage as an `outside` row.

### 6. Generation

- **`/new` offers saved work.** Built. While a person follows
  creation, before the generator starts, classify@1 is asked of each
  saved workflow with steps and each agent with a task (up to 40):
  "would running `saved` as it is do what `request` asks?", with the
  request and the item's kind, name and what it does. Code offers at
  most three at 0.7 and above. The creation then waits on `/new/[id]`:
  "Run this" runs the saved item on the creation's model and stops the
  creation as handed on; "Make something new" goes on as before and is
  not asked again. No classifier, nothing saved, an error or nothing
  at 0.7 goes on with no stop. Rules in
  `packages/rules/src/saved-offers.ts`, the check in
  `packages/runtime/src/run/saved-offers.ts`. `pnpm eval:generation`
  cannot measure it (its runs are not shaped); a labelled set does
  (`pnpm --filter @werkerai/worker eval:saved-offers`, 30 requests
  against tenant-a's 34 saved items, labelled before judging,
  2026-11-29): 13 right offers, no wrong one, 3 of 16 fits missed
  (each at 0.57 to 0.58, so creation went on); none of the 9 near
  misses (the same kind of work on another subject) was offered. About
  16k classifier input tokens a request, against about $0.03 for an
  average generated run.
- **Reuse: the generator sees only agents that may fit.** Built, on
  wherever classify@1 is bound. Before the generator plans, classify@1
  is asked of each saved agent it would be shown (up to 40): "could
  `agent`, as its role describes it, do the work `request` asks for,
  or one stage of it?". Only a clear no (0.3 and below) is left out; a
  yes, an unsettled answer or none keeps the agent, and without a
  classifier every agent is shown, as before. Rules in
  `packages/rules/src/agent-fit.ts`. `pnpm eval:generation` on
  tenant-a (39 to 40 saved agents), once without it and once with it,
  2026-11-29: the generator was shown 3 to 19 agents; its input fell
  from 473k to 353k tokens over the 29 generation cases (25% less),
  its turns from 51 to 49, and the cost stayed the same ($0.255 both,
  the classifier priced at 0 in the catalogue; about 20k Jev tokens a
  run). 23 and 25 of 29 passed, 26 and 29 of 34 with the factory
  cases: one run each, so within noise. It saves input tokens, not
  turns.
- **Shaping: not built.** The shaping turn decides between a round of
  questions and a brief, and proposes the brief the person approves
  even when it asks nothing, so an answer to "does this need
  questions?" could only save that turn by skipping the brief, which
  is a change to what the person approves, not a decision model.
  `pnpm eval:generation` could not measure it either: its runs are not
  shaped.
- **Tools: not built.** It would cut the tool text in a step's prompt,
  not turns, and a dropped tool a step needs fails the step. Measured
  on tenant-a (11 connections), 2026-11-29: a step's first turn,
  system prompt, tools and task together, is 3.4k to 4.6k input
  tokens, against 8.7k to 79k for an average step turn on the busiest
  recent runs, 86% to 94% of it read from cache. The tool text is at
  most that first turn, so at most about 5% to 30% of a step's input,
  most of it at the cached price.

### 7. Shell gate

Not built (assessed 2026-11-29). The idea was to ask classify@1
whether a command destroys something before `shell@1` runs it. A run's
shell is in a sandbox of its own, so only what outlasts the run
matters:

- **`/work`:** each step that finishes done saves it as a new commit
  of the project on the worker (`save_project_version`), and earlier
  versions are kept, so a wiped `/work` is a new version, not a loss
  ([projects](projects.md)).
- **Git history and service calls:** the gateway lets a push that
  rewrites or deletes history, and a request with any method through a
  key reference, through
  ([sandboxes, not built](sandboxes.md#not-built)).

A classifier on the command text would miss the same thing done from a
script (`python tidy.py`, `npm run release`), and by the rule an
unsure answer runs the command, so it could only ever be a second
check. Those two are security work: deterministic rules where the
change leaves the sandbox cover them whatever runs it.

### 8. Providers and bindings

Most decision models take TypeSafe's request shape (`state` and typed
`questions` to a `systemone` endpoint), so a provider is mostly
configuration, not a new adapter.

**First: OpenRouter.** Werker already has the `openrouter` adapter for
chat. One key and one connection serve both kinds, checked with a real
key on 2026-11-29:

- Decision calls go to `/api/v1/systemone` (pi-ai's
  `typesafe-system-one` API), chat to `/api/v1/chat/completions`.
  Sending a model to the other endpoint is refused with HTTP 400.
- `GET /api/v1/models` leaves decision models out;
  `?output_modalities=decisions` lists them (45 that day) and `=all`
  lists both. They carry
  `architecture.output_modalities: ["decisions"]`.
- Prices are real, per input token only, so their cost is not 0 as
  `jev-latest` direct is. OpenRouter's live list is ahead of pi-ai's
  catalogue (for example `liquid/d1.2`, `google/gemini-decision-1`).

Built 2026-11-29:

- `openrouter` serves classify@1 (`classify_implementations` in
  `packages/connections/src/classify.ts`). Its connection check asks
  OpenRouter whether the key is accepted, and the hourly model check
  does not list OpenRouter, so neither needed a change.
- A new OpenRouter connection binds `typesafe/jev-1.14` when the
  tenant has no classifier (`default_classifier_model` in
  `packages/connections/src/models.ts`); other adapters keep their
  catalogue's first.
- Admin → Models has a "Decision model" row: every classifier the
  tenant's connections offer, with its price per million input tokens;
  choosing one rebinds classify@1.
- Checked on tenant-a with OpenRouter's `~typesafe/jev-latest`, the
  same model as `jev-latest` direct: the saved work check (scored
  against the 34 items it was labelled with) gave 13 right offers, 1
  wrong (a step agent at 0.70, on the bar) and 3 of 16 fits missed,
  against 13, 0 and 3 direct; the outcome labels 37 of 49 right with
  the same 1 wrong, against 38 (one run had since been stopped, which
  code settles differently). A run's classifier calls now cost a real
  amount ($0.000038 for 908 tokens) where direct Jev costs 0.

**Then:** Cloudflare Workers AI (Clef, Clef Flash, Clef Omni, Jev),
Vercel AI Gateway and OpenCode, which pi-ai 1.5.0 already lists, and a
llama.cpp `/v1/systemone` endpoint for self-hosters with open weights
(pi-ai's `llama-cpp-classify` API). Add them to `provider_for` in
`packages/connections/src/models.ts`, with a binding per purpose, fast
for gates and accurate for judging, and the binding screen that
[capabilities](capabilities.md) lists as not built. Which model is
chosen should come from Werker's own labelled runs, not published
leaderboards, which measure different tasks.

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
