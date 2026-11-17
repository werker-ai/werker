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
  turn. Members who are not addressed are not run; they are given the
  room's messages the next time they are.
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
  several, or everyone. Starting a conversation from a factory page
  works the same way; the lead is the default.

The tools are in `packages/runtime/src/workflow.ts`; dispatch, the
join and the follow-up are in `packages/db/src/factory-rooms.ts`.

## Conversation prompt

Every turn is given a conversation prompt before the member's own
instructions: how to talk in the room and how to ask others. The
built-in text is `factory_conversation_prompt` in
`packages/domain/src/factories.ts`. A factory can replace it under
Team → How this team talks (`factories.conversation_prompt`).

## Limits

- **24 turns per user message** (`factory_wave_turn_limit`). Members
  can ask each other, so two of them could otherwise keep a room
  running, and spending, indefinitely. An ask that would pass the
  limit is refused and the member is told to reply with what it has.
- **One ask per turn.** A turn can call `ask_members` or `open_room`
  once, naming as many members as it needs.
- **No change to a member while its team is working.** Editing a
  member, its agent or its equipment is refused while any turn in its
  factory is queued, running or waiting for an answer.

## Failure and stopping

- A member whose turn fails, is stopped or reports nothing still
  counts as finished. The asker's follow-up is told which.
- Stopping a member's turn therefore gives whoever asked it a
  follow-up; stop that too to end the exchange.
- An ask recorded by an attempt that lost its lease is not sent by the
  attempt that replaces it.

## Not built

- Unaddressed members do not read the room as it happens, as they do
  in the video; they see it when next addressed.
- A room does not link to the rooms opened from it.
- The factory page's conversation list does not update live.
- Typing `@name` in a message does not address a member; use the
  recipient control.

## Tests

- `packages/db/src/factory-rooms.postgres.test.ts`: the whole flow
  against a real database. It only runs with
  `WERKER_FACTORY_PG_TEST=1` and a disposable database on port 55439.
- `pnpm eval:generation --only factory`: four cases on real models,
  described in [the generation check](generation-check.md).
