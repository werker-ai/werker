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
  never posted. Each read is a model call; a factory can switch
  reading along off (`factories.listen`). It applies to the user's
  messages and to what members ask, not to replies.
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
  (`components/factory/conversation-list.svelte`). While the team is
  being
  [written from its brief](agents-workflows-factories.md#a-factorys-team-from-its-brief),
  the composer keeps what is typed but Start conversation is off.
- **Work tab, right** (`factory-rail.svelte`): a "Waiting on you" card
  per open question, answered in place with the same `answer_run` form
  /decisions leads to (`waiting-card.svelte`), and the project card:
  name, version number and time, the files the newest version changed
  (files in hidden folders such as `.svelte-kit/` last,
  `lib/factory/files.ts`), file count, Browse files
  (`/files?project=<id>`) and Run it, which starts the existing
  preview and shows `project-preview.svelte` under it
  (`project-card.svelte`). Without a project it says so in one line.

## Settings

Each factory sets these under Team → Rooms
(`apps/web/src/lib/components/factory/room-settings.svelte`):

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
- **No turn while the team is being set up.** While a run is writing
  the team
  [from the brief](agents-workflows-factories.md#a-factorys-team-from-its-brief),
  a message to the factory is refused and no member can be edited; a
  team with turns queued, running or waiting cannot be set up again.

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

- A listening member's "quiet" reply that does not open with the
  marker (for example "Exactly (quiet)") is posted and shows as a
  reply to the person (`is_quiet` in
  `packages/db/src/factory-rooms.ts`).
- Members do not read each other's replies as they arrive, only the
  user's messages and what members ask. In the video they read every
  message.
- A member cannot stay quiet without a turn: the quiet marker is a
  convention in the prompt, matched leniently, not a tool.
- `/stop` across rooms (the rooms opened from this one) has only been
  read, not run: the browser check stopped turns in one room.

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

- `packages/db/src/factory-rooms.postgres.test.ts`: the whole flow
  against a real database. It only runs with
  `WERKER_FACTORY_PG_TEST=1` and a disposable database on port 55439.
- `packages/db/src/factory-starters.postgres.test.ts`: a starter saved
  from a factory, updated, used for a new factory with its room
  settings, and deleted, per tenant. It only runs with
  `WERKER_CONNECTIONS_PG_TEST=1` and a disposable database on
  `WERKER_PG_TEST_PORT`.
- `packages/db/src/factory-team.postgres.test.ts`: a team written from
  its brief once, by the run that holds it, with no turn queued
  meanwhile. Same switches as the starters test.
- `pnpm eval:generation --only factory`: five cases on real models,
  described in [the generation check](generation-check.md).
