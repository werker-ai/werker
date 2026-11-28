---
title: Versions of agents, workflows and factories
aliases:
  [versions, version history, history, restore, revert, change log]
---

# Versions of agents, workflows and factories

Each time a saved agent, workflow, factory or factory role preset
changes, Werker keeps a full copy of it as a numbered version, with
who changed it, when and why. A person can read what each version
changed and set the definition back to any earlier one.

The [audit log](observability.md#audit-log) records that an edit
happened. A version holds what the definition was. The planned
improvement loop
([workflow options](agents-workflows-factories.md#workflow-options))
needs versions to propose changes a person can review and undo;
nothing proposes changes yet.

## What a version holds

One row of `definition_versions` (`packages/db/sql/001_schema.sql`):
the tenant, the kind and ID of the definition, a version number that
counts up from 1 for that definition, the snapshot as JSON, `source`
(`user`, `system` or `agent`, as in the audit log), the user's ID and
email as it was then, an optional reason, `run_id` (the run that made
or motivated the change, set by a change asked for in words) and the
time. The app role can add and read rows, never change or delete them;
row-level security keeps a tenant to its own. There is no foreign key
to the definition, so versions outlive it.

The snapshot types are in `packages/domain/src/versions.ts`:

| Kind              | Snapshot                                                                                                                                                                          |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `agent`           | Name, role (instructions), default task, and for a factory member its factory, position, responsibilities, model and allowed tools.                                               |
| `workflow`        | Name, description and the ordered steps: name, agent ID and task.                                                                                                                 |
| `factory`         | Name, description, room settings (conversation prompt, turn limit, whether everyone reads every message) and each member: agent name and role, responsibilities, model and tools. |
| `factory_preset`  | The tenant's version of a role preset, or the built-in one (`customised: false`). Its ID is the role, `lead` or `member`.                                                         |
| `factory_starter` | Name, description, room settings and each member: role, name, instructions, responsibilities, model and tools.                                                                    |

Not in a snapshot: an agent's equipment, schedules, the plan a
definition was generated from, and the starter a factory came from.

## When a version is recorded

In the write functions of `packages/db`, in the same transaction as
the write (`record_version` in `packages/db/src/versions/record.ts`),
so the web app, the generator and any later caller are covered:

- `insert_agent`, `update_agent`, `insert_workflow`,
  `replace_workflow`, `insert_factory`, `update_factory_member`,
  `update_factory_settings`, `upsert_factory_preset`,
  `delete_factory_preset` and `save_generated_workflow`.
- Creation is version 1. A write that leaves the definition as its
  latest version has it records nothing.
- A change to a factory member records a version of the member's agent
  and of the factory, as each snapshot holds the member. Creating a
  factory records version 1 of the factory and of each member's agent.
- A definition with no version (saved by SQL that does not record one,
  or a role preset the tenant has not edited) gets its state before
  the change as version 1, by Werker, then the change as version 2.
- Each write function takes an optional author (`ChangeAuthor`). The
  web app passes the signed-in user
  (`apps/web/src/lib/server/author.ts`). The generator's saves are
  recorded as source `agent`, label `generator`, with the run in the
  reason. A caller that passes none is recorded as Werker (`system`).

## History and restore

- **Where:** a History button on an agent's page, a workflow's page, a
  factory's page and each card of `/factories/teams` opens a sheet
  (`apps/web/src/lib/components/history/`). It is read only when
  opened.
- **What it shows:** versions newest first, each with who, when, the
  reason if any, and what it changed from the version before. The
  current version's changes are open; earlier ones open on request. A
  short value shows before and after; a text of several lines shows a
  line-by-line change. The comparison is `diff_versions` in
  `packages/rules/src/version-diff.ts`, made on the server by
  `list_history` (`packages/core/src/versions.ts`). The newest 100
  versions are shown.
- **Workflow steps** are matched by name, then by place, so a step
  added at the start does not mark every later step as changed. A step
  both renamed and moved shows as one removed and one added.
- **Restore** asks for confirmation, then sets the definition back to
  that version and records the result as a new version with the reason
  "Restored version N" (`restore_version` in
  `packages/core/src/versions.ts`). Nothing in the history is removed.
  It needs the permission an edit needs (`update:agent` or
  `update:workflow`; factories and presets follow agents, as their
  other actions do) and is written to the audit log as `agent.saved`,
  `workflow.saved`, `factory.saved` or `factory.preset_saved` with
  `restored_version`.
- **The rules of an edit apply.** A restore is refused when a member's
  model is no longer offered, when a factory member would change while
  its team has turns queued, running or waiting, and when a workflow
  step's agent no longer exists. Restoring an agent's role or task
  sets its equipment aside, as an edit does.
- **A factory restore** sets back its name, description, room
  settings, teams, and each member's role, team, texts and settings,
  through the board's writer (`save_team`). Members added since are
  removed; a member removed since comes back as a new member with a
  new agent, as an agent that left a factory cannot rejoin it.

## Limits

- A version is not linked to its audit event. The web app writes the
  audit event after the change, in its own transaction; the two are
  matched by definition and time.
- A definition created before this was built, or written by SQL
  outside these functions, has no history until its next change.
- Versions are kept for ever; nothing prunes them, and a deleted
  definition's versions stay (the generator deletes what an earlier
  attempt of the same run saved).
- The history shows the newest 100 versions with no paging.
- Runs do not record which version of a definition they ran. A run
  keeps its own snapshot of the steps in `runs.workflow`.
- There is no way to give a reason when editing in the web app; only
  restores and the generator set one.

## Tested

- `packages/rules/src/version-diff.test.ts`: line changes, fields per
  kind, steps added, removed, moved and renamed, members by name.
- `packages/db/src/versions/versions.postgres.test.ts` (against a
  disposable Postgres, `WERKER_CONNECTIONS_PG_TEST=1`, port from
  `WERKER_PG_TEST_PORT`): version numbers and authors, no version for
  an unchanged or rolled-back write, tenant isolation, the app role
  cannot update or delete, the baseline version, factory and member
  versions together, restore of an agent and a factory, the refusal
  while a team is working, and the generator's version 1.
- `apps/web/src/lib/components/history/version-history.svelte.test.ts`
  (browser): the list, the changes shown, restore after confirmation,
  a refused restore, and no Restore without permission.
- `packages/core/src/versions.test.ts` (the database functions
  mocked): what a history compares, unknown kinds and IDs, the model
  check before a restore, the reason given, a workflow step whose
  agent is gone, and a preset going back to the built-in.

Not tested: the remote functions in
`apps/web/src/lib/history.remote.ts` (permissions, the audit event,
the refresh), the model check against a real tenant's models, and the
sheet on the four pages. Not looked at in a browser against a real
database.
