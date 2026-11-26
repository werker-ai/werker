---
title: UI direction and factory UX gaps
aliases: [UI, look and feel, design, factory templates]
---

# UI direction and factory UX gaps

Werker's primary interaction is **describe the work, then work with
the running result**. Configuration supports that interaction; it is
not what people should have to assemble before they can start.

This records earlier UI decisions recovered with `omnirecall` and the
2026-11-16 review of the imported factory implementation. The factory
UI has not been accepted: working backend flows and passing component
tests do not establish that it fits the product.

The logo, its colours and the theme tokens are in
[logo and colours](brand.md).

## Established direction

### Put the work first, options second

The Copilot reference was about how complexity is tucked away, not a
request to copy its appearance. The existing `/new` page demonstrates
the intended hierarchy:

- One prominent description/composer, with a clear primary action.
- Sensible starting choices; model and tool details in compact
  optional controls rather than a stack of required fields.
- A searchable model picker, with the selected value visible.
- Starter ideas that help someone begin, rather than a setup
  checklist.
- The command palette can carry a description into `/new`.

The earlier discussion explicitly placed intelligence in the
interface: Werker determines the agent/workflow needed and opens the
running item. It did not establish an additional configuration or
approval wizard. This principle also applies to factory entry: since
2026-11-24 `/new` also [makes a team](#a-team-from-new-2026-11-24)
when the description asks for one, with no route or mode of its own.

Manual editing remains useful. The distinction is between an optional
control for changing a decision and a mandatory form that makes the
user do Werker's definition work.

### Use the app's visual and interaction vocabulary

Read the existing screens as well as the primitive catalogue:

- `apps/web/src/lib/components/composer.svelte`: a description first,
  compact model/tool controls, Enter to submit and Shift+Enter for a
  newline, with focus returned after selecting a model.
- `apps/web/src/lib/components/model-picker.svelte`: searchable,
  provider-grouped model options and a selected-state indicator.
- `apps/web/src/lib/components/page-header.svelte` and the app layout:
  existing headings, actions, navigation and content spacing.
- `apps/web/src/lib/components/data-table/` and the agents/workflows
  lists: established list behaviour, row actions and empty states.
- `apps/web/src/lib/components/run/run-activity.svelte`: compact
  activity/attention information, with details available on demand.
- Run results, status badges and file components: the existing
  language for progress, waiting, errors and delivered work.

Use the current theme's CSS variables and semantic tokens. The user
explicitly asked for shared colour tokens, consistent charts and
aligned containers, not hard-coded colours. An early assistant's
suggestion of Copilot's exact green, flatness or sidebar layout was
not an approved replacement theme.

A shadcn card around every object does not, by itself, make a page
consistent. Match the existing information hierarchy, density and
interaction before choosing containers. Use the established responsive
patterns, labelled controls and keyboard behaviour; check narrow
layouts as well as desktop rather than relying on successful
compilation.

Component/form implementation guidance remains in
[the UI primitives skill](../.agents/skills/ui-primitives/SKILL.md).
Product copy stays in `apps/web/src/lib/messaging/`, one file per
area, re-exported by `apps/web/src/lib/messaging.ts`.

## Lists

Built 2026-11-24. Every table is
`apps/web/src/lib/components/data-table/`. It works in one of two
ways:

- **Paged by the database:** runs, files, agents, workflows and the
  audit log. The page asks for one page of rows (`ListQuery` in
  `packages/domain/src/lists.ts`: search words, chosen filter values,
  sort column, page, rows per page) and `read_list_page` in
  `packages/db/src/list-page.ts` searches, filters and sorts in SQL,
  so a search finds a row on any page. The page passes the result to
  the table as `remote`. Filter values and their counts come from the
  database, counted over the whole list.
- **Given every row:** factories, members, connections, the instance's
  audit events, Observability → Costs and a factory's rooms. The table
  searches, filters, sorts and pages the rows itself.

A table given a `detail` snippet (added 2026-11-26, used by Costs)
puts a button at the start of each row that opens what the row holds
in a row under it. A table given `filters` starts with those filter
values chosen (Costs starts on workflows and factories).

Both show the same controls once a list has more than 25 rows: rows
per page (25, 50, 100 or 200; 50 to start) and first, previous, next
and last page. The choice is not remembered between visits.

Limits that remain:

- An agent's or a workflow's own page lists its latest 20 runs.
- A paged search matches whole words typed anywhere in a row's text
  columns with `LIKE`; there is no full-text index, so it reads every
  row of the list.
- The agent pickers in the workflow builder and the factory form load
  the newest 200 agents (`list_agents`).

## Factory UX and template gaps

### What "templates" meant

The source video starts with an **empty factory**: a lead and member
agents that are templates, not specialists the user has already had to
configure. A member describes itself as having no lane, name or
mission. The team is subsequently specialised around the work, with
the lead as the main interface. Conversations/rooms organise work
involving the whole team or selected members.

The transferable idea is a starting structure that removes setup work.
It is not a requirement for a marketplace, a catalogue of elaborate
personas, a particular team size, or a literal copy of the video's UI.

### What the code actually provides

`packages/domain/src/factories.ts` defines two role presets:
`preset:lead` and `preset:member`. They contain a role, name and
generic instructions. `packages/db/src/factories.ts` instantiates
independent saved agents from those presets or clones existing saved
agents.

That is useful plumbing, but it is not the intended starter
experience:

- `create-factory.svelte` selects the two preset IDs but initialises
  each model and responsibility as blank. The user must fill them in.
- `packages/core/src/factories.ts` also requires a model and nonempty
  responsibilities for every member. This is a contract/defaults gap,
  not something solved solely by hiding the form fields.
- Closed 2026-11-24: a new factory's default team is written from its
  brief ([below](#team-from-the-brief-2026-11-24)). It is one model
  call that writes the members, not a conversation with the person.
  The lead's delegation tool is still not a team-configuration tool.
- Closed 2026-11-24: the description is the brief that call reads.

The first two points describe the dialog as imported; the
[rework](#list-and-creation-rework-2026-11-17) and
[role presets](#role-presets-2026-11-17) replaced them. The accurate
status is **the default team is written from the brief at spike
quality, not reviewed by the user and not run on a real model**. Do
not report onboarding as accepted because the code path exists.

### Where the imported screens diverged

The table records the imported UI reviewed on 2026-11-16, before the
factory detail and thread polish below.

| Imported implementation                                                                                                       | Mismatch                                                                                                                                                      |
| ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/factories` places the entire creation form below the list.                                                                  | Browsing factories also exposes a large setup surface.                                                                                                        |
| Creation asks for name/description and repeats template, model, responsibilities and shell/classify controls for each member. | Users assemble the team before they can describe work to its lead. Presets do not remove the required setup.                                                  |
| Factory model controls use ordinary select menus, dropping the existing picker's provider grouping and search.                | A parallel interaction for something the app already handles.                                                                                                 |
| The factory detail page leads with member/configuration cards, then threads and a required thread-subject form.               | Configuration and naming come before the conversation about work.                                                                                             |
| `message-composer.svelte` presents a full recipient field, textarea and submit button.                                        | It does not reuse the compact composer interaction; the route does default the recipient to the lead, so manual recipient selection is not actually required. |
| Member editing expands configuration in the main factory page.                                                                | Advanced controls compete with the working conversation rather than supporting it.                                                                            |

Relevant files are under `apps/web/src/lib/components/factory/` and
`apps/web/src/routes/(app)/factories/`. These findings come from the
current code and the user's UI feedback, not a new screenshot/browser
audit. The imported screens do reuse primitives and theme tokens; the
main failure is the interaction model, not the absence of shadcn.

### Factory detail and thread polish

The detail view now puts a first-message composer and conversations
before configuration. The first message supplies the thread title and
is sent to the lead; failed sends keep the created thread and message
idempotency key for retry. Team inspection and member editing live in
a secondary sheet. Threads use a compact recipient control, readable
agent Markdown and separate run/artifact links.

Factories expand in the app sidebar to show saved teams, with the
current factory selected on its detail and thread routes. Factory and
thread names replace IDs in breadcrumbs. This is presentation and
interaction polish, not conversational team specialisation or a new
factory-onboarding implementation.

### List and creation rework (2026-11-17)

`/factories` is now a table like the agents and workflows lists, with
a New factory button that opens a dialog. The dialog
(`apps/web/src/lib/components/factory/create-factory.svelte`) asks
only for a name and what the team works on. It resolves the rest:

- Members: the lead preset and one specialist preset, then
  [written from the brief](#team-from-the-brief-2026-11-24). A Team
  control adds specialists or copies a saved agent instead; that team
  is kept as set up. A saved [starter](#starters-2026-11-24) can
  supply the whole team instead.
- Name, instructions, responsibilities, model and tools: from the
  role's preset (below). A model picked in the dialog overrides the
  presets' models for the whole team.

Each member's name, instructions, responsibilities, model and tools
are edited afterwards in one form in the Team sheet. Not accepted by
the user yet.

### Role presets (2026-11-17)

`/factories/presets` edits what a new lead and a new specialist start
with, per tenant: name, instructions, responsibilities, model and
allowed tools. The built-in presets are in
`packages/domain/src/factories.ts`; a tenant's edited version is a row
in `factory_presets` (one per role), and Reset deletes it. Until a
preset is edited, its model is the first the tenant offers, a lead has
no tools and a specialist has every tool the tenant has. Editing a
preset changes factories created afterwards only; members are
independent copies. This replaces the earlier plan note that presets
need no table or management UI.

### A team from `/new` (2026-11-24)

Built at spike quality; run once on a real model, in a browser. The
person describes the work on `/new` (or in the command palette, which
carries the text there) and Werker decides between an agent, a
workflow and a team.

- **Who decides:** the generator. Its brief
  (`packages/runtime/src/workflow/generate-brief.ts`) says a team is
  for a standing team or an ongoing collaboration directed with many
  requests; work stated once is an agent or workflow, and repeating
  work is a schedule.
- **How:** the generator calls `define_factory` with a name and what
  the team works on
  (`packages/runtime/src/workflow/define-factory.ts`). The worker
  saves the factory with the lead and specialist presets on the model
  picked on `/new`, and queues the run that
  [writes the team from the brief](#team-from-the-brief-2026-11-24)
  (`packages/runtime/src/run/factory.ts`).
- **Once only:** the factory's ID is worked out from the run's ID
  (`run_factory_id` in `packages/db/src/created-factory.ts`), so a
  replayed run makes one factory, and no column links the two.
- **Where the person lands:** the creation page opens the factory's
  page, where the team setup is followed live. `/new/<run>` and
  `/runs/<run>` of that run redirect there afterwards.

Not built or not checked:

- The run that made a team is listed with the runs as "planning": it
  never gets a workflow of its own.
- Whether the generator picks a team too often or too rarely:
  `pnpm eval:generation` has no team case and was not rerun.
- The `/new` composer offers no starter to begin a team from.

### Dictation (2026-11-24)

Built at spike quality; checks and unit tests pass. The OpenAI calls
were run from a test page (credential minted, speech sent over WebRTC,
words returned one by one); the mic button itself was not yet clicked.

- **What it is:** a microphone button in the `/new` composer
  (`apps/web/src/lib/components/dictation-button.svelte`). Words are
  written into the box as they are heard; the box is read-only until
  dictation ends. It stops itself after five minutes.
- **Setting:** Admin → Models → Dictation
  (`apps/web/src/lib/components/admin/dictation-model.svelte`,
  `tenant_settings.dictation_model_id`). Off by default; while off
  there is no button.
- **Models:** `openai/gpt-live-transcribe` only
  (`packages/connections/src/dictation.ts`). Fireworks is not offered:
  its streaming transcription endpoints answered 503 on 2026-11-24.
- **How audio travels:** the browser sends the microphone straight to
  OpenAI over WebRTC (`apps/web/src/lib/dictation/openai-live.ts`).
  Werker's servers never receive it.
- **The key:** the web app cannot open a connection's key, so it asks
  a worker over `dictation_requested`; the worker mints a credential
  that starts transcription sessions for 60 seconds and answers over
  `dictation_answered` (`packages/runtime/src/dictation.ts`,
  `packages/core/src/dictation.ts`). The credential is not stored.
- **Not built:** dictation is not metered or shown in usage, nothing
  limits how often a member starts it, and it is only on `/new`.

### Planning model (2026-11-24)

Built at spike quality; run once in a browser (run `de074cfd`: GPT-5.6
Sol planned, GPT-5.6 Luna did the step).

- **What it is:** a tenant setting in Admin → Models
  (`apps/web/src/lib/components/admin/planning-model.svelte`,
  `tenant_settings.planning_model_id`). The planning model reads the
  description, decides between an agent, a workflow and a team, and
  writes it. The model picked on `/new` then only does the work.
- **Unset (the default):** the model picked on `/new` plans too, as
  before.
- **In a run:** the worker gives the generator's conversation the
  planning model (`packages/runtime/src/run/planner.ts`,
  `packages/runtime/src/workflow/generate-phase.ts`); steps keep the
  run's model. A team made from `/new` is written by the planning
  model; its members run on the picked model.
- **When it cannot be used** (no longer offered or allowed, or its
  connection has no key): the run's model plans, and the worker's log
  says why. Nothing tells the person in the web app.

Not built:

- Using it for "Set up the team again from the brief" and the New
  factory dialog: those still use the lead's model.
- Two connections of one provider: the run's connection's key is used
  for both models.
- A check when a run is queued; it is resolved when the run starts.

### The `/new` page (2026-11-24)

- The composer becomes the "You asked for" box and the heading moves
  to the top as one view transition between `/new` and `/new/<run>`
  (`apps/web/src/routes/(app)/new/+layout.svelte`, the CSS at the end
  of `apps/web/src/routes/layout.css`). Browsers without view
  transitions, or with reduced motion, change page plainly.
- Ideas are a menu in the composer beside the tools, not cards under
  it. Both pages are `max-w-3xl`.

### Starters (2026-11-24)

Built at spike quality; not reviewed by the user. A starter is a
tenant's saved description of a whole team, so the next factory starts
from a shape that worked instead of the bare presets. The idea is the
template → factory → back-port loop in the video transcribed in the
sibling `../transcripts/the-meta-software-factory/` (01:56,
06:06–10:26, 13:35–14:23); its UI and its "meta factory agent" are not
copied.

- **What it holds:** a name and description, each member's role, name,
  instructions, responsibilities, model and allowed tools, and the
  room settings (conversation prompt, turn limit, reading along). No
  conversations, runs or equipment. One row in `factory_starters`;
  members are a JSON column.
- **Save as starter:** Team → Starter on a factory page
  (`apps/web/src/lib/components/factory/starter-actions.svelte`). One
  click; the starter takes the factory's name and description.
- **Update starter (the back-port):** offered on a factory that has a
  starter. It replaces that starter's members and room settings with
  the factory's as they are now. Factories that already exist are not
  changed: members are independent copies, as with presets.
- **Which starter a factory has:** `factories.starter_id` is the
  starter it was created from. A factory created without one is linked
  to the first starter saved from it. Deleting a starter clears the
  link and leaves its factories alone.
- **New factory:** once the tenant has a starter, the dialog shows a
  "Start from" control beside the model picker; the default is still
  the presets and still asks only for a name and what the team works
  on. With a starter chosen the Team control becomes a count, and a
  model is sent only when the person picks one (then it applies to the
  whole team).
- **Resolving at creation:** `resolve_starter_members`
  (`packages/rules/src/factory-starters.ts`) checks each member
  against what the tenant offers now. A model it no longer offers
  becomes the first it does, as a preset's does; a tool it does not
  have is dropped, never granted. `resolve_team` in
  `packages/core/src/factories.ts` is the one place a new factory's
  member list is decided before it is saved.
- **Managing:** `/factories/presets` lists starters under the role
  presets, with Rename and Delete.
- **Permissions and audit:** reading needs `view:agent`; saving,
  updating, renaming and deleting need `update:agent`, as presets do.
  They record `factory.starter_created`, `factory.starter_updated` and
  `factory.starter_deleted`.

Not built:

- Editing a starter's members directly: change a factory and update
  the starter from it.
- Telling the person which models were replaced or tools dropped when
  a factory is created from a starter.
- Sharing starters between tenants, built-in starters, and any
  catalogue of them.
- Version history for starters.
- Writing a starter's team from the brief at creation: a starter is
  copied as saved. Team → Set up from the brief does it afterwards.

### Team from the brief (2026-11-24)

Built at spike quality; not reviewed by the user, and not run on a
real model (`pnpm eval:generation` has no case for it). The idea is
the "owner" agent that takes a factory from empty to running by
writing its members' missions from a one-line purpose, in the video
transcribed in the sibling `../transcripts/the-meta-software-factory/`
(19:16–23:17). Werker has no standing owner agent and no approval
step: the write is one run, and [History](definition-versions.md) is
the undo.

- **When it runs:** a factory created in the dialog with a brief, no
  starter, and the team left as the dialog first shows it (the lead
  preset and one specialist preset). `specialises_at_creation` in
  `packages/rules/src/factory-team.ts` is the rule.
- **When it does not:** an empty brief, a starter, or any change in
  the Team control (another specialist, a copied saved agent). Those
  teams are kept as the person set them up. `create_factory` only does
  it when the caller asks (`specialise`), which the web app does and
  the evals do not.
- **What is written:** for the lead and each specialist, a name,
  responsibilities on one line and standing instructions. The
  generator chooses 1 to 4 specialists (`factory_max_specialists`),
  never fewer than the factory has: a member is not removed, as it may
  have conversations.
- **What is not its choice:** models. A member keeps its model, and an
  added specialist gets the first specialist's. Tools are only ever
  narrowed: a member may be given those it has now that the tenant
  still has; an added specialist, the specialist preset's. A tool
  outside that is refused by `define_team` and filtered again when the
  team is saved.
- **Where it runs:** a queued run in the worker on the lead's model
  (`factory_team_setups` links it to the factory). It reuses creation:
  the workflow task's `team` phase, a generator conversation with one
  tool, `define_team`, and the same `creation` run events.
- **The page:** the factory opens at once. While the run works, the
  factory page shows "Setting up the team from your brief…" with what
  the generator last said, live
  (`apps/web/src/lib/components/factory/team-setup.svelte`). When it
  is done the page lists who each member is in one line, until the
  factory has a conversation.
- **A message sent early:** the composer stays usable and keeps what
  is typed, but Start conversation is off until the team is written,
  and says so. The server refuses a message in that time too
  (`send_factory_message`, and a trigger on `factory_turns`), so no
  turn runs on the preset lead and none is lost.
- **Failure:** no model for the lead, a model error, or a team that
  never fits the bounds. The factory keeps the members it had, the
  page says why, and Try again queues it again. Nothing is half
  written: the members are written in one transaction, once
  (`apply_team_setup`), also when the run is retried or re-claimed.
- **Again:** Team → Set up from the brief (`team-setup-again.svelte`)
  edits the brief and rewrites every member, whoever wrote it. Refused
  while the team is working. It needs `update:agent`.
- **Cost and audit:** the run's usage is recorded like any run and
  counted as the factory's on `/observability`. Audit events:
  `factory.team_setup_queued`, and from the worker as `system`,
  `factory.team_set_up` and `factory.team_setup_failed`.

Not built:

- A conversation with the person about the team: the generator cannot
  ask a question.
- Reading the brief at `/new`, or from a starter at creation.
- Removing or merging members when a team is set up again.
- Showing what changed before it is written; History shows it after.
- A model-backed eval case.

### Rooms (2026-11-17)

The room page lists who is in the room, shows who each message
addresses, and shows a member's turn under the message it answers
while it is working, waiting for an answer, or after it failed. The
composer's recipient control addresses one member, several, or
everyone. See [factory rooms](factory-rooms.md).

### Direction for the corrective design

The intended first-use path is a factory starter and a description of
its work, followed by the lead conversation. Team/configuration
details should be inspectable and editable without becoming
prerequisites for that conversation.

A starter needs to resolve enough configuration to begin: the lead's
coordination role, member starting instructions, an available model
and a meaningful tool configuration. An "unassigned" member can lack a
domain-specific mission without forcing the person to author its whole
configuration. Resolve defaults against the tenant's actual available
models/tools; do not invent a provider, silently grant capabilities or
merely remove server validation.

Specialising the initial team from the user's brief is distinct from
ongoing autonomous self-reconfiguration. The latter was deferred in
the original plan; that does not make mandatory per-member setup the
right first-use experience. The initial specialisation is
[built](#team-from-the-brief-2026-11-24), not yet reviewed.

Questions still to settle when designing the correction:

- Where the factory starter fits in the existing description/command
  palette flow, without introducing a competing creation experience.
- How model/tool defaults are resolved and exposed as optional
  changes.
- Whether the team written from the brief is good enough to start
  from: it has not been run on a real model or seen by the user.
- How thread creation/title and team inspection fit around the main
  conversation without adding another form before the first message.

These remaining onboarding questions describe the intended direction;
the detail and thread polish above does not implement them.

## Acceptance beyond backend tests

A later UX review should establish that a person can start from the
factory templates and describe work without writing every member's
instructions or selecting every member's model/tools. Opening a
factory should lead naturally to its conversations, with the lead
already the normal recipient. Specialist targeting and configuration
remain available as secondary controls.

Review beside `/new`, the existing model picker and the saved-work
lists, including keyboard and narrow-screen use. Check what the
templates save and what the defaults mean, not only that Create
submits successfully.

The runtime evals exercise delegation, Q&A, context retention and
results. They do not prove that the creation experience is
appropriate: the eval harness supplies the configuration
programmatically. Keep runtime, configuration and UX acceptance
separate in completion reports.

## Sources and provenance

Recovered from project sessions with `pnpx omnirecall`; original
screenshots were not re-rendered in this documentation pass. Earlier
assistant proposals are context, not independent user approval.

- **2026-11-09, session `899fc8173909`** (native Claude session
  `fb0c5ae8-7528-4ace-b76d-b04dab7833ae`): user clarified that the
  Copilot reference was not to be copied like for like, and asked
  about an empty space with complexity in options. The following
  proposal describes the input box and optional chips. Refs:
  `m2.899fc8173909.CIXlo98xhzF`, `m2.899fc8173909.l6fM6UkKrLr`.
- **Same session, 19:04:** the user asked whether the aesthetic was
  documented. The reply said only primitive/form guidance existed and
  proposed a UI document; it did not establish that one was written.
  Refs: `m2.899fc8173909.VYPCVjBdoYv`, `m2.899fc8173909.shmA8wvPyAj`.
- **2026-11-10, session `4c6740274585`**, titled
  `werker-project-health-assessment`: user placed intelligence in the
  description interface, choosing agent/workflow and opening the
  running item; svortie was a reference, not something to copy
  directly. Ref: `m2.4c6740274585.dL2D7yf_ZtB`.
- **2026-11-10, session `3f92aea57ab1`** (native Claude session
  `7347377d-2d7b-4ed5-8a25-daaa0c2c7d75`): user requested consistent
  chart alignment and CSS variable tokens rather than hard-coded
  colours. Ref: `m2.3f92aea57ab1.1RdsI86aX0D`.
- **Factory source:**
  [IndyDevDan's small-agent-team demonstration](https://www.youtube.com/watch?v=hYIymEMB9x4),
  08:08–08:21 for empty templates, 09:25 for the lead, and 09:47–11:51
  for rooms. The timestamped transcript and rework notes are in the
  sibling
  `../transcripts/fable-5-2-is-cracked-but-this-goes-beyond-the-model/`.
- **2026-11-16, current review:** the user rejected the
  configuration-heavy factory UI as inconsistent with the app and
  asked for documentation of that gap and the missing template
  experience.

To retrieve an archived message, for example:

```sh
pnpx omnirecall read m2.899fc8173909.l6fM6UkKrLr --context 1 --json
```
