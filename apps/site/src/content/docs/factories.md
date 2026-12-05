---
title: Factories
description:
  A saved team with a lead that you send work to, how to make one,
  talk to it in rooms, change its members and reuse the team.
updated: 2026-12-01
aliases: [team, lead, member, room, saved team, starter]
---

# Factories

A factory is a team that keeps working on one thing, such as a
website: a lead, and specialists the lead hands work to. Use one when
you will direct the work with many requests. For work you can state
once, use an [agent or workflow](agents-and-workflows.md).

Factories are at spike quality.

## Making one

Describe the team's work in **New**, or use **New factory** on the
Factories page. Werker asks questions and shows a brief, as for any
work, then fits a team to it. You can start from a saved team instead.

A factory works when it is messaged. It does not run on a schedule.

## Rooms

A conversation with a factory is a room.

- **Who you address:** the lead, unless you pick someone else.
  `@name`, `@lead` and `@all` address members.
- **Asking each other:** members can ask other members, or open a new
  room for some of them. Their replies come back to whoever asked.
- **Reading along:** other members in the room see the message and
  stay quiet unless it is theirs. Each read is a model call, and a
  factory can switch it off.
- **`/status`** asks the lead for a report.
- **`/stop`**, for people who may stop runs, stops the room's work and
  whatever it set off in rooms its members opened.

Messages between members fold into one line; open it to read them.
Each member's reply is a run you can open. The panel beside the room
shows what each member is doing, what is waiting for you, the project
and what the conversation has cost.

A member whose turn fails or is stopped counts as finished, and
whoever asked it is told. Stopping one turn therefore gives the asker
another: stop that too, or use `/stop`.

## Questions for you

A member that needs an answer stops and asks. The question is in the
room, on the factory's page and in **Decisions**. Answer it in any of
them.

## Changing the team

On the factory's **Team** page:

- **Ask for a change** in words. Werker shows it as a difference per
  member; apply it or discard it.
- **Edit a member:** instructions, responsibilities, model and tools.
  For a workspace MCP server, give the member `connections_list` to
  find the connection, `mcp_list_tools` to discover its tools and
  `mcp_call_tool` to call them. The call permission applies to all MCP
  connections in that workspace, not just one server.
- **Teams:** up to four, each with its own lead and at most four
  members, under the factory lead. Drag members between them, or use
  the menu.
- **Remove a member:** its messages stay. A lead cannot be removed
  until another member leads.

A change you asked for applies to the next turns, and cannot be
applied while the team has work queued, running or waiting.
**History** restores an earlier team.

### With more than one team

A factory lead asks team leads, a team lead asks its own members and
the other leads, and a member asks its own team. You can address
anyone.

Each room belongs to a team, or is the leads' room. `@` and a team's
name reaches that team's lead, `@all` reaches the team (or the leads,
in their room), and `@factory` reaches the factory lead. A message in
a team's room never wakes another team.

### Room settings

- **Conversation prompt:** what every member is told about talking in
  the room, before its own instructions.
- **Turns per message:** how many turns one of your messages may set
  off, counting every ask, follow-up and read. It is 24 to start with.

- **Everyone reads every message:** reading along, on to start with.

## Saved teams

**Save as starter** keeps a team to make more factories from. The
Teams page shows each saved team, how its factories have done and
which have changed since. **Copy into starter** brings a factory's
changes back.

Every workspace starts with one default team, "New members", which new
factories and new members start from. You can edit it but not delete
it.

## Files

A factory's members share one [project](projects.md). The factory's
page shows what the newest version changed, and **Run it** starts it.

## Limits

- Fitting a team to a brief, and changing one by asking, have been
  tested with scripted models and in component tests, not on a real
  model.
- Deleting a factory removes its rooms and messages. Runs, costs and
  its project stay.
