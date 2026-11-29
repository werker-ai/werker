---
title: UI design
aliases: [UI, look and feel, design, factory templates]
---

# UI design

Werker's primary interaction is to describe the work, then work with
the running result. Configuration supports that; people should not
have to assemble it before they can start.

This page has the design rules, then how each part of the UI that it
owns works. Factory pages, starters, teams and rooms are in
[agents, workflows and factories](agents-workflows-factories.md) and
[factory rooms](factory-rooms.md). The logo, its colours and the theme
tokens are in [logo and colours](brand.md).

## Design rules

### Put the work first, options second

- One prominent description box with a clear primary action.
- Sensible starting choices. Model and tool details sit in compact
  optional controls, not a stack of required fields.
- A searchable model picker with the selected value visible.
- Ideas that help someone begin, not a setup checklist.
- The command palette can carry a description into `/new`.

Werker works out the agent, workflow or team the description needs and
opens the running item. There is no separate configuration or approval
wizard: `/new` makes a
[team](agents-workflows-factories.md#a-team-from-new) when the
description asks for one, with no route or mode of its own. The
questions and brief on `/new` ([shaping](#shaping-on-new)) are the one
review step.

Manual editing stays available. The line is between an optional
control for changing a decision and a mandatory form that makes the
user do Werker's definition work.

### Use the app's visual and interaction vocabulary

Read the existing screens as well as the primitive catalogue:

- `apps/web/src/lib/components/composer.svelte`: a description first,
  compact model and tool controls, Enter to submit, Shift+Enter for a
  newline, focus returned after picking a model.
- `apps/web/src/lib/components/model-picker.svelte`: searchable,
  provider-grouped options and a selected-state indicator.
- `apps/web/src/lib/components/page-header.svelte` and the app layout:
  headings, actions, navigation and spacing.
- `apps/web/src/lib/components/data-table/` and the agents and
  workflows lists: list behaviour, row actions and empty states.
- `apps/web/src/lib/components/run/run-activity.svelte`: compact
  activity and attention information, with details on demand.
- Run results, status badges and file components: the language for
  progress, waiting, errors and delivered work.

Rules:

- Use the theme's CSS variables and semantic tokens, never hard-coded
  colours.
- A card around every object does not make a page consistent. Match
  the existing hierarchy, density and interaction before choosing
  containers.
- Use the established responsive patterns, labelled controls and
  keyboard behaviour. Check narrow layouts, not only desktop.
- Use `Hint` on the existing control or truncated text for optional
  explanations on hover and keyboard focus. Keep an icon button's
  accessible name, and show reasons for disabled actions without
  requiring a tooltip. Chart data uses the chart's own tooltips.
- Product copy lives in `apps/web/src/lib/messaging/`, one file per
  area, re-exported by `apps/web/src/lib/messaging.ts`.

Component and form guidance is in
[the UI primitives skill](../.agents/skills/ui-primitives/SKILL.md).

### Factories

- A factory is created by describing its work in the `/new` composer,
  held in the New factory dialog on `/factories`; the team comes from
  a saved team or is fitted to the brief. See
  [the New factory dialog](agents-workflows-factories.md#new-factory-dialog).
- Team and configuration can be inspected and edited but are not
  needed before the first conversation with the lead.
- Defaults are resolved against the models and tools the tenant has.
  Werker does not invent a provider or grant a tool silently.
- The factory page and room layout follow the chat conventions in
  [factory rooms](factory-rooms.md#the-factory-page).
- `/factories/teams` (Teams) leads with the saved teams as cards and
  marks the tenant's default team, which new factories and members
  start from, with a Default badge: a team is built and changed member
  by member, or by asking with a diff shown before anything is saved.
  See [starters](agents-workflows-factories.md#starters).
- A saved team's page and a factory's Team page are one page
  (`apps/web/src/lib/components/team-page/team-page.svelte`), given a
  source of kind `starter` or `factory`: change it by asking, the
  board, room settings, recent changes, History and Delete for both; a
  saved team adds a Saved team label, Try it, Rename, how its
  factories have done and the factories that changed since; a factory
  adds Save as starter and Update starter, and removes a member on its
  own after a confirm.
- Teams share one board on that page
  (`apps/web/src/lib/components/teams/`): the factory lead above, a
  column per team with its lead first, "+ Add team" last, the board
  scrolling sideways in its own container. A member moves by dragging
  its handle, by keyboard (focus the handle, Space, arrows, Space;
  Escape cancels; each step is announced) or by "Move to team" in its
  menu. A limit is shown where it bites: a full team's Add member and
  a fifth team are refused with the reason. One team keeps the plain
  member list. Each team has one chart colour, the factory lead the
  primary; marks tell members apart. See
  [teams](factory-rooms.md#teams).

## Lists

Every table is `apps/web/src/lib/components/data-table/`. It works in
one of two ways:

- **Paged by the database:** runs, agents, workflows and the audit
  log. The page asks for one page of rows (`ListQuery` in
  `packages/domain/src/lists.ts`: search words, chosen filter values,
  sort column, page, rows per page) and `read_list_page` in
  `packages/db/src/list-page.ts` searches, filters and sorts in SQL,
  so a search finds a row on any page. The page passes the result to
  the table as `remote`. Filter values and their counts come from the
  database, counted over the whole list.
- **Given every row:** factories, members, connections, the instance's
  audit events, Observability → Costs and a factory's rooms. The table
  searches, filters, sorts and pages the rows itself.

A table given a `detail` snippet (used by Costs) puts a button at the
start of each row that opens what the row holds in a row under it. A
table given `filters` starts with those filter values chosen (Costs
starts on workflows and factories).

Both show the same controls once a list has more than 25 rows: rows
per page (25, 50, 100 or 200; 50 to start) and first, previous, next
and last page. The choice is not remembered between visits.

Limits:

- An agent's or a workflow's own page lists its latest 20 runs.
- A paged search matches whole words typed anywhere in a row's text
  columns with `LIKE`; there is no full-text index, so it reads every
  row of the list.
- The agent pickers in the workflow builder and the factory form load
  the newest 200 agents (`list_agents`).

## The `/new` page

The person describes the work on `/new` (or in the command palette,
which carries the text there). The generator decides between an agent,
a workflow and a team ([how](agents-workflows-factories.md#workflow)).

- The composer becomes the "You asked for" box and the heading moves
  to the top as one view transition between `/new` and `/new/<run>`
  (`apps/web/src/routes/(app)/new/+layout.svelte`, the CSS at the end
  of `apps/web/src/routes/layout.css`). Browsers without view
  transitions, or with reduced motion, change page plainly.
- Ideas are a menu in the composer beside the tools, not cards under
  it. Both pages are `max-w-3xl`.
- The composer has a [dictation](#dictation) button when dictation is
  set up, and the [`@` and `/` menus](#mentions-and-commands-on-new).
- **Progress:** `/new/<run>` and a team's ask box list what the
  generator says and looks at as it works
  (`apps/web/src/lib/components/creation/creation-lines.svelte`,
  `apps/web/src/lib/components/starter/ask.svelte`). What a model
  reasons is never shown, whichever model it is: while it reasons the
  line reads "Thinking… 12s" and goes when it is done
  (`creation/thinking-label.svelte`). The feed sends no reasoning text
  (`part_lines` in `packages/runtime/src/creation-feed.ts`); runs
  before 2026-11-29 stored it, and `creation_view` in
  `apps/web/src/lib/creation.ts` ignores it. What the generator says
  renders as markdown while it streams.

## Shaping on `/new`

`/new/<run>` shapes described work with the person before anything is
saved, whichever of an agent, a workflow or a factory it becomes. The
generator-side flow (`request_details`, `propose_brief`,
`approve_brief`) is in
[agents, workflows and factories](agents-workflows-factories.md#workflow).

- **Stages:** the page says what is being shaped ("Shaping an agent",
  "a workflow", "a factory"; "Shaping your work" until the planner has
  said) and "Step n of 4": Understand, Questions, Brief, Start
  (`apps/web/src/lib/components/creation/shaping-progress.svelte`,
  `shaping_stage` in `apps/web/src/lib/shaping.ts`). Stages count
  stages, not questions.
- **Questions:** one card per round, written by the planner with
  `request_details`: at most four questions (`most_questions` in
  `packages/rules/src/creation.ts`), each with a recommended answer
  already picked, other answers where it gave any, and "Something
  else" for free text
  (`apps/web/src/lib/components/creation/creation-questions.svelte`).
  A question that recommends nothing is free text. At most two rounds
  (`most_rounds` in `packages/rules/src/shaping.ts`): after the
  second, the planner is not given the tool.
- **Brief:** the planner's `propose_brief` stops creation with what
  will be made (kind, name, summary, its steps or members), what done
  means and what was assumed
  (`apps/web/src/lib/components/creation/creation-brief.svelte`).
  "Approve and start" saves the work and starts it. "Change answers"
  reopens the question card with the earlier answers picked; a brief
  written without questions offers "Edit the request" instead. A
  complete description goes straight to the brief.
- **Just do it now:** a button beside the stages while the work is
  being shaped. At the questions it sends the answers as picked (the
  recommended ones unless changed) and starts; at the brief it
  approves. Pressed while the planner is working, it is held in the
  page and sent when the planner stops (lost if the page is closed).
  Afterwards the planner saves without a brief to approve and writes
  what done means and what was assumed itself.
- **Looking up:** when a search, page-reading or MCP connection is
  connected, the planner has `look_up`
  (`packages/runtime/src/workflow/look-up.ts`) and is told not to use
  it by default. The page shows "Looking up …" with the planner's own
  words. An HTTP connection only takes the search and page requests
  the registry lists for its service (`lookup_request_problem` in
  `packages/rules/src/lookups.ts`); an MCP connection only tools its
  server marks `readOnlyHint`. Each call is in the audit log as
  `service.called`. At most four per planning conversation.
- **Where it is kept:** where shaping stands is `runs.pause.shaping`
  (`Shaping` in `packages/domain/src/shaping.ts`). `runs.shape` says
  the run is shaped at all: `/new` sets it; the command line
  (`enqueue --describe`, unless `--shape`) and the generation check do
  not, and plan at once.

Tested:

- Unit tests for the rules, tools and brief; browser component tests
  for the card, the brief and the stages
  (`creation-shaping.svelte.test.ts`).
- Five real runs on 2026-11-27 with `gpt-5.6-luna`. Three through the
  core functions the page calls: a factory through questions, a
  changed answer, a brief and "just do it now"; an agent that looked
  up a version through Tavily and went straight to a brief; an agent
  started from the question card with "just do it now". Two in a
  browser as the dev user: an agent through the card (one answer
  changed, one typed), the brief and "just do it now" there, to its
  run page with the brief on the Plan card; and an agent started with
  "just do it now" from a card of two free-text questions.

Not built or not checked:

- In a browser: a factory, "Change answers", a lookup line, a second
  round of questions, and "just do it now" pressed while the planner
  works. A lookup through an MCP connection has unit tests only.
- "Just do it now" pressed while the planner works is not stored on
  the run.
- The saved brief cannot be edited as a brief. For a factory it is
  kept in `factories.brief`; for an agent or workflow it is shown on
  the run's Plan card only.
- An agent the planner reused keeps its own plan: the brief is on the
  run and its steps, not on that agent.
- Whether the planner asks too much or too little: no eval case covers
  shaping, and `pnpm eval:generation` has no team case.

## Mentions and commands on `/new`

Typing `@` at the start of a word, or `/` at the start of the message,
opens a menu under (or above) the text box that filters as the person
types. Arrow keys move, Enter or Tab picks, Escape closes and keeps
the text; Enter sends only while the menu is closed. A picked `@`
mention stays in the text as `@handle` (the name with hyphens for
spaces); a picked command is taken out of the text. An unknown `/word`
stays plain text. The same menu is in a factory's composers
([factory rooms](factory-rooms.md#how-a-room-works)).

- **Menu:** `apps/web/src/lib/trigger-menu.ts` (where a trigger is,
  filtering, replacing the word),
  `apps/web/src/lib/components/trigger-menu/` (keyboard state and the
  list, a combobox with `aria-activedescendant`).
- **Badges in the text:** each recognised mention has a badge
  background where it sits in the sentence. The text box stays a plain
  textarea; a layer behind it draws the same text invisibly with a
  `bg-accent` span round each mention, follows its scroll and reserves
  the same scrollbar space
  (`apps/web/src/lib/components/composer/mention-mirror.svelte`,
  ranges from `apps/web/src/lib/mention-ranges.ts`). On `/new` only
  mentions picked from the menu get one.
- **`@` menu:** Connections (search providers, GitHub, MCP servers),
  Agents and workflows (saved ones that run by themselves), Projects.
  Each group only when the member's role may use it (`mention_rights`
  in `apps/web/src/lib/server/picks.ts`). Picks also show as chips
  under the box, with the commands; a chip is the only way to take a
  pick back (deleting the `@word` does not), so the chips stay.
- **Commands:** `/agent`, `/workflow`, `/factory` (what is made; the
  planner must obey), `/now` (start without shaping, as "Just do it
  now"), `/schedule` (a picker of every hour, day or week with the
  minute, hour and weekday;
  `apps/web/src/lib/components/composer/schedule-pick.svelte`).
- **Sent as data:** the picks are form fields beside the description
  (`queue_run` in `apps/web/src/lib/runs.remote.ts`), never parsed out
  of the text. The server checks each ID against the tenant and the
  role (`resolve_picks` in `packages/core/src/picks.ts`), refuses a
  team given a project, saved work or a schedule, and keeps them on
  the run: `runs.picks`, and `runs.project_id` for the project.
- **The planner:** every pick is read again by ID when the run starts
  (`packages/runtime/src/run/picked.ts`) and becomes explicit lines in
  its instructions (`picks_instructions` in
  `packages/rules/src/picks.ts`), logged on the run as a `picked`
  event. A mentioned search provider is preferred, not required: the
  planner may use a better connected one and say so under Assumed.
  Every other pick is firm, and a plan that leaves one out is sent
  back (`picks_problems`). A picked schedule replaces the plan's.
- **Project:** a mentioned project wins over the run's usual owner
  (`run_owner` in `packages/db/src/projects.ts`): the run loads it
  into `/work` and saves back to it, and so do later runs of the agent
  or workflow it saved. See [projects](projects.md).

Tested:

- Unit tests for the menu, the ranges, the picks and the planner's
  lines; browser component tests for both composers
  (`composer.svelte.test.ts`, `message-composer.svelte.test.ts`,
  `start-conversation.svelte.test.ts`), including a picked mention
  drawn in a badge.
- In a browser on 2026-11-27 as the dev user with `gpt-5.6-luna`:
  `@tavily` and `@preview-test-static` picked with Enter and Tab,
  Escape on an unknown `@word`, `/now` picked with the arrows. The run
  was queued with those picks and `shape = false`, its `picked` event
  carried the Tavily and project lines, it planned with no questions,
  loaded the project's 2 files and saved a third back to the same
  project. Badges were checked lined up while typing, wrapping, at a
  narrow window, scrolled, and in light and dark.

Not built or not checked:

- In a real run: `/agent`, `/workflow`, `/factory`, `/schedule`, a
  mentioned agent, workflow, GitHub or MCP connection (unit and
  component tests only); a rerun of saved work going back to its
  mentioned project.
- The mentionable lists are read once per page load; saved agents,
  workflows and projects are capped at 200 each, and the menu shows at
  most 40 options.
- No other text box has mentions or commands beyond `/new` and a
  factory's composers.

## Dictation

A microphone button in the `/new` composer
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

Tested: checks and unit tests pass. The OpenAI calls were run from a
test page (credential minted, speech sent over WebRTC, words returned
one by one).

Not built: the mic button was not clicked in the app. Dictation is not
metered or shown in usage, nothing limits how often a member starts
it, and it is only on `/new`.

## Planning model

A tenant setting in Admin → Models
(`apps/web/src/lib/components/admin/planning-model.svelte`,
`tenant_settings.planning_model_id`). The planning model reads the
description, decides between an agent, a workflow and a team, and
writes it. The model picked on `/new` then only does the work.

- **Unset (the default):** the model picked on `/new` plans too.
- **In a run:** the worker gives the generator's conversation the
  planning model (`packages/runtime/src/run/planner.ts`,
  `packages/runtime/src/workflow/generate-phase.ts`); steps keep the
  run's model. A team made from `/new` is written by the planning
  model; its members run on the picked model.
- **When it cannot be used** (no longer offered or allowed, or its
  connection has no key): the run's model plans, and the worker's log
  says why. Nothing tells the person in the web app.

Tested: one run in a browser (run `de074cfd`: GPT-5.6 Sol planned,
GPT-5.6 Luna did the step).

Not built:

- A change to a factory's team by asking uses the planning model, as a
  starter's does; nothing in the web app says which model it was.
- Two connections of one provider: the run's connection's key is used
  for both models.
- A check when a run is queued; it is resolved when the run starts.
