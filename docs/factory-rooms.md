---
title: Factory rooms
aliases:
  [rooms, chat room, ask_members, open_room, conversation prompt]
---

# Factory rooms

Built 2026-11-17 at spike quality. A factory thread is a room: several
members take part, a message can address several of them, and members
can ask each other. It replaces the first version, where a lead could
hand one task to one specialist once.

Source: the room behaviour in the video recorded in
[UI direction](ui.md#sources-and-provenance) (09:47–16:44).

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
  text ([ui](ui.md#-mentions-and--commands-2026-11-27)). `/status`
  sends the lead a fixed request for a report
  (`apps/web/src/lib/room-menu.ts`). Starting a conversation from a
  factory page works the same way; the lead is the default.
- **Room links.** A message links to the room its turn opened, and
  that room links back. A factory's list of rooms updates live.

The tools are in `packages/runtime/src/workflow/step-tools.ts`;
dispatch, the join and the follow-up are in
`packages/db/src/factory-rooms.ts`.

## What the room shows

Built 2026-11-27
([the room page](ui.md#factory-page-and-room-redesign-2026-11-27)).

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

A [starter](ui.md#starters-2026-11-24) saves these three settings with
the team, and a factory created from it starts with them.

## Fixed rules

- **One ask per turn.** A turn can call `ask_members` or `open_room`
  once, naming as many members as it needs.
- **No change to a member while its team is working.** Editing a
  member, its agent or its equipment is refused while any turn in its
  factory is queued, running or waiting for an answer.
- **No turn while the team is being set up.** While a run is writing
  the team [from the brief](ui.md#team-from-the-brief-2026-11-24), a
  message to the factory is refused and no member can be edited; a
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
  (`stop_room` in `packages/db/src/room-stop.ts`). Checked in a
  browser on 2026-11-27: two queued turns stopped, then one running
  turn; no follow-up started. No database test covers it.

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
