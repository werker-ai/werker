---
title: Factory rooms
aliases:
  [rooms, chat room, ask_members, open_room, conversation prompt]
---

# Factory rooms

A factory thread is a room: several members take part, a message can
address several of them, and members can ask each other. The design
follows the room behaviour in the video listed under
[sources](agents-workflows-factories.md#sources) (09:47–16:44).

## How a room works

- **Participants.** A member joins a room when a message addresses it
  (`factory_thread_participants`).
- **Addressing.** Every message lists the members it addresses
  (`factory_messages.recipients`). Each addressed member is given a
  turn and replies.
- **Reading along.** The other members already in the room are given
  the message too, as a listening turn (`factory_turns.listening`).
  They are told to stay quiet unless it is squarely theirs and nobody
  addressed covers it. A quiet member reports `(quiet)`, which is
  never posted; a short report that names it, such as "Exactly
  (quiet)", counts too (`is_quiet` in
  `packages/db/src/rooms/quiet.ts`). Each read is a model call; a
  factory can switch reading along off (`factories.listen`). It
  applies to the user's messages and to what members ask, not to
  replies.
- **Read-along check.** When the tenant has `classify@1` bound, a
  listening turn first asks it whether the message is about the
  member's responsibilities, given the message, its author, who it
  addresses and the member (`listen_gate` in
  `packages/runtime/src/run/listen-gate.ts`, the question and rule in
  `packages/rules/src/listen-gate.ts`). Below 0.3 the turn ends
  `(quiet)` at once, with no sandbox and no model turn, and its
  activity says "skipped reading along"; otherwise, and whenever no
  classifier is bound or the call fails or takes over 10 seconds, it
  runs as before. The call's cost is on the listening run.
- **Turns.** A turn is one run answering one message
  (`factory_turns`). Its final report is posted to the room as the
  member's message. The private transcript is not.
- **Asking.** During a turn a member can call `ask_members` with other
  members' IDs and one message. The message is posted when the turn
  finishes, and each member asked takes a turn. When all of them have
  finished, the asker gets a follow-up turn with their replies. A
  member asked this way can ask others in turn.
- **New rooms.** `open_room` does the same in a new room with only the
  members named, and the follow-up comes back to the room it was
  called from.
- **The user.** The room page's composer addresses one member,
  several, or everyone, from the recipient control or by typing
  `@name` (the member's name with hyphens for spaces), `@lead` or
  `@all` (`apps/web/src/lib/mentions.ts`). Typing `@` opens a menu of
  the members, `@lead` and `@all`; a picked one is typed in and
  addresses the member, and recognised mentions show as badges in the
  text ([menu and badges](ui.md#mentions-and-commands-on-new)).
  `/status` sends the lead a fixed request for a report
  (`apps/web/src/lib/room-menu.ts`). Starting a conversation from a
  factory page works the same way; the lead is the default.
- **Room links.** A message links to the room its turn opened, and
  that room links back. A factory's list of rooms updates live.

The tools are in `packages/runtime/src/workflow/step-tools.ts`;
dispatch, the join and the follow-up are in
`packages/db/src/factory-rooms.ts`.

## What the room shows

- **The person's messages, in full:** a message is the person's when
  they wrote it, or when a member wrote it to them. A member's message
  is to the person when it addresses nobody (a reply to a member who
  asked addresses that member, `settle_factory_turn` in
  `packages/db/src/factory-rooms.ts`) and the first turn of its
  member's chain answered the person's message. A follow-up turn
  continues an earlier turn of the same member
  (`factory_turns.continues_run_id`), so a member's final report back
  to the person after asking others is shown in full too.
- **Between members, folded:** everything else (asks, replies to an
  ask, and a member reading along who speaks up about an ask). Runs of
  such messages that come one after another fold into one line, "Team
  worked for X · N messages between members", where X runs from the
  message shown before the fold to the last folded one. A final report
  between two folds splits them.
- **Where:** `room_feed` and `is_for_person` in
  `apps/web/src/lib/factory/fold.ts` (unit tests in `fold.test.ts`).
  The factory page's conversation list picks each room's latest
  message to or from the person with the same rule in SQL
  (`room_states` in `packages/db/src/team-status.ts`).
- **Work in progress:** turns queued or running are live rows at the
  end of the feed; a turn waiting for the person's answer is a card
  with the answer form there. A turn that ended with nothing posted
  (failed, stopped, finished without replying) still shows under the
  message it answers.
- **Live:** the room's stream re-reads on a message in the room and on
  any run of the tenant changing status (`follow_factory_thread` in
  `packages/core/src/factory-threads.ts`), and also sends the
  factory's status for the side panel (`follow_factory_status` in
  `packages/core/src/factory-status.ts`).

## The room page

`apps/web/src/routes/(app)/factories/[id]/threads/[thread_id]/+page.svelte`.
Everything shown is read from the database; the status is followed
live.

- **Layout like a chat:** the room fills the space under the app's
  header and the page does not scroll. Its header stays at the top,
  the composer at the bottom, and only the feed scrolls between them
  (`followed-feed.svelte`); the side panel scrolls on its own. Below
  `lg` the panel is behind a "Team and project" button that opens it
  in a sheet, and the participant badges are hidden.
- **Member colours and marks:** each member has a chart token
  (`chart-1` to `chart-5`, by member order, lead first) and a
  two-letter mark, the same in messages, the status strip, the panel
  and the recipient control (`lib/factory/marks.ts`,
  `member-mark.svelte`).
- **Bubbles:** the person's messages sit in a plain muted bubble on
  the right; a member's message to the person sits in a plain bubble
  on the left, with a very faint tint of the member's colour, and its
  mark, name, "→ you" or recipients, time and View run above it. All
  four corners have the same radius; there is no tail and no coloured
  edge (`message-bubble.svelte`).
- **Fold:** messages between members fold into one line, "Team worked
  for X · N messages between members" with the members' marks; opened,
  each is one compact line "TL → SD: text" linking to its run
  (`room-fold.svelte`). The rule is under
  [what the room shows](#what-the-room-shows).
- **Live rows:** each turn queued or running shows at the end of the
  feed with who, on what, for how long and View run; a question
  waiting for the person shows there as a card with the answer form
  (`room-live.svelte`).
- **Following:** the feed opens at its bottom and follows new content
  while the person is within 80px of the bottom; scrolled up, it stays
  put and shows "New messages ↓", which scrolls down and goes once
  they are at the bottom. Only messages and live rows count as new: a
  fold the person opens does not (`followed-feed.svelte`, rule in
  `lib/factory/follow.ts`). Smooth scrolling, instant under reduced
  motion.
- **Side panel** (`room-panel.svelte`): Team (each member's state),
  Waiting on you (each open question; Answer jumps to the card in this
  room or opens the other room), Project (the project card, compact)
  and This conversation (turns, cost, started, and `/stop` as a button
  for a role that may stop runs).
- **No toasts for this room:** while a room is open, the "Run
  finished/failed/waiting" notices for its own turns are not shown;
  runs elsewhere, including the factory's other rooms, still are
  (`toasts_here` in `lib/run/feed.ts`, used by
  `components/run/run-watch.svelte`).
- **Motion:** the brief, the fold, the live rows and the cards use
  `slide_open`, new feed items `line_enter`.

## The factory page

`apps/web/src/routes/(app)/factories/[id]/+page.svelte`.

- **Header:** the name, one line of purpose (the description's first
  paragraph, clamped to one line, all of it on hover), History and
  Team (`page-header.svelte` `one_line`, `lib/factory/purpose.ts`).
  The Team button opens the team sheet.
- **Brief:** folded by default; "Done means" and "Assumed" as lists
  from `factories.brief`, and the whole description under "What it
  works on" when one line cannot hold it
  (`components/factory/factory-brief.svelte`).
- **Status strip:** each member with its colour and mark, its state
  and one line of what it is doing (working for how long and on what,
  waiting for whom or to start, waiting for your answer, idle), then
  "N waiting on you" and "Today $x"
  (`components/factory/status-strip.svelte`, `member-state.svelte`,
  rules in `lib/factory/status.ts`). Today is from the page's own
  midnight; `*` marks a cost whose sandbox or service part is not
  counted yet.
- **Tabs:** Work (default) and Metrics. Metrics holds the
  `FactoryWork` metrics and the rooms table.
- **Work tab, left:** the start-conversation composer and the
  conversations, newest first, each with its subject, a state pill
  (working, waiting on you, answered) and its latest message to or
  from the person with its author
  (`components/factory/conversation-list.svelte`). While a new
  factory's team is being
  [fitted to its brief](agents-workflows-factories.md#a-factorys-team-changed-by-asking),
  the composer keeps what is typed but Start conversation is off
  (`team_fitting` in `apps/web/src/lib/factory/fit.ts`). How the fit
  went is on the page's activity stream (`change`); the page does not
  show it yet.
- **Work tab, right** (`factory-rail.svelte`): a "Waiting on you" card
  per open question, answered in place with the same `answer_run` form
  /decisions leads to (`waiting-card.svelte`), and the project card:
  name, version number and time, the files the newest version changed
  (files in hidden folders such as `.svelte-kit/` last,
  `lib/factory/files.ts`), file count, Browse files
  (`/projects?project=<id>`) and Run it, which starts the existing
  preview and shows `project-preview.svelte` under it
  (`project-card.svelte`). Without a project it says so in one line.

## Teams

Built 2026-11-27 at spike quality. A factory has one factory lead
(`factory_members.role = 'lead'`, in no team) and 1 to 4 teams
(`factory_teams`: name, one line of purpose, position).

- **One team:** the factory lead leads it and it has no lead of its
  own. Such a factory looks and behaves as before teams: one strip,
  every member in every room, `@lead` and `@all` as before. Every
  factory and starter saved before teams became one team called "Team"
  (migration at the end of `packages/db/sql/001_schema.sql`).
- **Two or more:** each team has exactly one team lead
  (`role = 'team_lead'`) and at most 4 members besides it.
- **Limits** are rules in `packages/rules/src/teams/limits.ts`
  (`team_plan_problems`, constants `factory_max_teams`,
  `factory_max_team_members` in `packages/domain/src/factories.ts`):
  at most 4 teams, one lead each, at most 4 members, names of at most
  40 characters that differ from each other, from members' names and
  from `lead`, `all`, `everyone` and `factory`. The board, the server,
  starter and factory proposals all check them and show the sentence
  where it bites.

Who may ask whom (`ask_refusal` in
`packages/rules/src/teams/shape.ts`, enforced in `ask_targets`,
`packages/runtime/src/run/room.ts`, so a refused `ask_members` or
`open_room` fails with that sentence):

- The factory lead asks team leads only.
- A team lead asks its own members, the factory lead and the other
  team leads.
- A member asks its own team (its lead included).
- With one team anyone may ask anyone. The person may address anyone
  from any room.

Rooms:

- Each room belongs to a team (`factory_threads.team_id`) or, with
  null, is the leads' room, shown as "Whole factory (leads)". A room
  `open_room` opens belongs to the team of everyone in it, else it is
  a leads' room (`room_team`; `factory_asks.room_team_id`).
- **Reading along** applies only to the room's readers who are in it:
  its team's members in a team room, the leads in the leads' room
  (`room_readers`). A lead of another team asked into a room answers
  but does not read along, so a message in a team room never wakes
  another team (`send_factory_message` in
  `packages/core/src/factory-threads.ts`, `listener_ids` in the
  runtime).
- **Mentions** (`room_mentions`, `mentioned_ids`; the web app's
  `mentioned_members` with a scope): `@<team>` (its name with hyphens)
  addresses that team's lead; `@lead` is the room's lead (the team
  lead in a team room, the factory lead in the leads' room); `@all` is
  the team in a team room and the leads in the leads' room; `@factory`
  is the factory lead. The server resolves mentions in the text too.
- **Turns per message** count as before, across teams.
- **Fold:** a message between leads of different teams folds like one
  between members; only messages to or from the person stay unfolded
  (`apps/web/src/lib/factory/fold.ts`).

What the person sees (two or more teams):

- **Factory page:** "Team 3 · 7" (teams · agents) in the header opens
  the Team page; with one team it reads "Team" and the member count.
  The status strip has a Factory row and one row per team (name in its
  colour, lead, each member's mark and state dot, what the busy member
  is doing) and the totals at the right (`status-strip.svelte`,
  `strip-rows.svelte`). Each conversation carries its team's badge or
  "Whole factory (leads)" (`conversation-team.svelte`). Start
  conversation picks the room's team or the leads' room and addresses
  that room's lead.
- **Room page:** the team badge by the title; the placeholder "Message
  Frontend… (@ for a member or a team, / for commands)"; the `@` menu
  lists the room's members, the teams via their leads, `@lead`, `@all`
  and `@factory`; the recipient control is grouped by team and reads
  "To: Frontend (via Team Lead)"; the side panel shows the room's team
  with states and "Other teams, through their leads".
- **Colours:** each team one chart colour (`chart-1` to `chart-5` by
  position), the factory lead the primary colour, members told apart
  by their two-letter marks (`member_marks`, `lib/factory/marks.ts`).
- **Team page** (`/factories/<id>/team`,
  `apps/web/src/routes/(app)/factories/[id]/team/+page.svelte`): the
  same page as a saved team's
  (`apps/web/src/lib/components/team-page/team-page.svelte`), with
  [change by asking](#changing-the-team-by-asking), the
  [team board](agents-workflows-factories.md#starters), room settings,
  recent changes and History, Delete, and Save as starter or Update
  starter. The board is saved with `edit_factory_teams`
  (`packages/core/src/teams/edit.ts`, `packages/db/src/teams/edit.ts`)
  as one transaction and one factory version; audit
  `factory.teams_changed`. A removed team's rooms become leads' rooms.
  Edit opens the member editor in a sheet (`update_factory_member`).
  Remove in a member's menu asks first, saying its messages stay, and
  shows the server's refusal in the confirm. Changes apply to new
  turns. The board is read-only while the team is being fitted to its
  brief, which the factory page shows above the conversations, or why
  it failed (`components/factory/team-fit.svelte`). Breadcrumbs read
  Factories › the factory › Team. Component tests only
  (`components/team-page/team-page.svelte.test.ts`,
  `components/starter/members.svelte.test.ts`); not tried in a browser
  yet.

## Changing the team by asking

Built 2026-11-28, server side only: the factory's team is changed the
way a starter's is. It replaces the separate run that wrote a team
from its brief (table `factory_team_setups`, dropped). The details,
what is tested and what is not are in
[a factory's team changed by asking](agents-workflows-factories.md#a-factorys-team-changed-by-asking).

- **Ask, apply, discard:** a request queues a run that proposes the
  team after it; the proposal is shown against the factory's team as a
  diff (`read_change`, `packages/core/src/starters/changes.ts`) and
  applied to the live rows in one transaction, or discarded. Applying
  is refused once the factory changed after it was asked
  (`factories.updated_at`), and while any of its turns is queued,
  running or waiting. Turns that ran before it finished with the team
  as it was.
- **A new factory:** `/new` without a starter queues the same change
  with `factory_fit_request`, applied as soon as it is proposed. No
  message is taken until it ends.
- **Removing a member:** `factory_members.removed_at`. The member's
  messages and turns stay under its name (`Factory.former_members`);
  it is out of the team, `@` mentions, the board, the status strip,
  asks, reading along and new turns. A lead is not removed, nor the
  last member of a one-team factory; refused while the team works.
- **Deleting a factory:** for good, after a confirm on its Team page,
  which then opens `/factories`. Refused while a turn or a change is
  under way. Runs, their usage and totals, versions, audit events and
  its project stay; Observability → Costs shows "Deleted factory" for
  its costs.

## Settings

Each factory sets these under Room settings on its Team page
(`apps/web/src/lib/components/starter/room.svelte`, the same form a
saved team uses):

- **Conversation prompt.** Every turn is given it before the member's
  own instructions: how to talk in the room and how to ask others. The
  built-in text is `factory_conversation_prompt` in
  `packages/domain/src/factories.ts`.
- **Turns per message.** How many turns one user message may set off,
  counting every member asked, every follow-up and every member
  reading along. Members can ask each other, so without a limit two of
  them could keep a room running, and spending, indefinitely. An ask
  that would pass the limit is refused and the member is told to reply
  with what it has. The built-in is 24 (`factory_default_turn_limit`).
- **Everyone reads every message.** On by default; see Reading along.

A [starter](agents-workflows-factories.md#starters) saves these three
settings with the team, and a factory created from it starts with
them.

## Fixed rules

- **One ask per turn.** A turn can call `ask_members` or `open_room`
  once, naming as many members as it needs.
- **No change to a member while its team is working.** Editing a
  member, its agent or its equipment is refused while any turn in its
  factory is queued, running or waiting for an answer.
- **No turn while a new team is being fitted.** While the change that
  fits a new factory's team to its brief works, a message to the
  factory is refused and no member can be edited. A change by asking
  that a person asked for does not hold messages back; applying it
  waits until no turn is queued, running or waiting.

## Failure and stopping

- A member whose turn fails, is stopped or reports nothing still
  counts as finished. The asker's follow-up is told which.
- Stopping a member's turn therefore gives whoever asked it a
  follow-up; stop that too to end the exchange.
- An ask recorded by an attempt that lost its lease is not sent by the
  attempt that replaces it.
- **Stopping a room.** `/stop` in a room's composer (shown to a member
  who may stop runs) stops every turn of the room that is queued,
  running or waiting, and every such turn those set off in rooms they
  opened, with no follow-up turn: the exchange ends there. Asks they
  were waiting on are marked `factory_asks.stopped_at`. A member of
  another room who asked for a stopped turn still gets its follow-up.
  The composer says how many turns it stopped, here and elsewhere
  (`stop_room` in `packages/db/src/room-stop.ts`). The room panel has
  a `/stop` button for a role that may stop runs.

## Not built

- Members do not read each other's replies as they arrive, only the
  user's messages and what members ask. In the video they read every
  message.
- A member cannot stay quiet without a turn: the quiet marker is a
  convention in the prompt, matched leniently, not a tool.
- `/stop` across rooms (the rooms opened from this one) has only been
  read, not run: the browser check stopped turns in one room.
- Teams: a team lead asking across teams and the leads' room were run
  once on a real model (DeepSeek V4.1 Flash, 2026-11-28), not in an
  eval.

## Tests

- Unit tests: the fold rule (`lib/factory/fold.test.ts`), marks and
  colours (`marks.test.ts`), member state, room pill and times
  (`status.test.ts`), the purpose line (`purpose.test.ts`), the follow
  rule (`follow.test.ts`), hidden files last (`files.test.ts`), room
  messages (`room-view.test.ts`) and the toast rule
  (`lib/run/feed.test.ts`), all under `apps/web/src/lib`.
- Browser component tests: the strip (`status-strip.svelte.test.ts`),
  the fold and bubbles (`thread-messages.svelte.test.ts`), the waiting
  card (`waiting-card.svelte.test.ts`), following
  (`followed-feed.svelte.test.ts`) and the room page.
- Checked in a browser on 2026-11-27 on a local factory: the factory
  page and the room in light and dark at 1440px and at 400px; the
  brief folds; the strip showed members working, waiting for another
  member and idle, and changed live; Run it started a preview and gave
  its link; the room folded member-to-member messages and showed
  replies to the person in full; live rows appeared while turns ran
  and went when they finished; the feed followed new messages at the
  bottom and stayed put with "New messages" shown when scrolled up;
  the composer stayed at the bottom; no toast appeared for the room's
  own turns. `/stop`: two queued turns stopped, then one running turn;
  no follow-up started. `@` menu picked a member and addressed it, and
  `/status` sent the request to the lead.
- Not checked: a question waiting for the person in a browser (no turn
  was in `needs_input`; the waiting card and its answer are component
  tests only), and `/stop` from the panel button. No database test
  covers `/stop`.

- Teams, unit: limits, who may ask whom, readers, mentions, room team
  (`packages/rules/src/teams/*.test.ts`); the team diff
  (`packages/rules/src/starters/team-diff.test.ts`); `@backend`
  reaching Backend's lead and no listener from another team
  (`packages/core/src/teams/teams.test.ts`); refused cross-team asks,
  listeners and room instructions
  (`packages/runtime/src/run/room.test.ts`); board operations and
  keyboard moves (`apps/web/src/lib/factory/board/`,
  `components/teams/keyboard.test.ts`); browser components for the
  board (add team, move by keyboard), the per-team strip, the team
  badge and `@backend` in a team room. On Postgres
  (`packages/db/src/teams/teams.postgres.test.ts`): the one-team
  migration on old-shape data, and team edits. Same switches as the
  starters test.
- Teams, in Chrome on 2026-11-27 (real model runs): built starter
  "Shop rebuild" with Frontend, Backend and QA on the board (add team,
  rename, keyboard move), Try it made a factory with the three teams;
  a Frontend room message with `@backend` was answered by Backend Lead
  (and Team Lead, the room's default recipient), and no other team
  took a turn; the per-team strip, badges and a keyboard move on the
  factory's Teams page; light, dark and 400px. SvelteKit To-Do Factory
  (one team) looked as before, with a Teams link added.
- `packages/db/src/factory-rooms.postgres.test.ts`: the whole flow
  against a real database. It only runs with
  `WERKER_FACTORY_PG_TEST=1` and a disposable database on port 55439.
- `packages/db/src/factory-starters.postgres.test.ts`: a starter saved
  from a factory, updated, used for a new factory with its room
  settings, and deleted, per tenant. It only runs with
  `WERKER_CONNECTIONS_PG_TEST=1` and a disposable database on
  `WERKER_PG_TEST_PORT`.
- `packages/db/src/teams/change.postgres.test.ts`: a proposal applied
  to a factory (and refused when stale), removing a member (and its
  refusals), deleting a factory with its runs and totals left. Same
  switches as the starters test.
- `pnpm eval:generation --only factory`: five cases on real models,
  described in [the generation check](generation-check.md).
