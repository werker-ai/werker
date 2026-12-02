---
title: Workspaces and access
description:
  'How workspaces, roles, permissions and row-level security are
  designed and built.'
updated: 2026-12-01
aliases:
  [
    tenants,
    tenancy,
    rbac,
    roles,
    permissions,
    row-level security,
    rls,
  ]
---

# Workspaces and access

[What's built](#whats-built) lists the parts that work; the rest is
the design they follow. Adding people and changing roles in the app is
in [users and access](../users-and-access.md).

## Workspaces

A workspace is private: a company with several users, or one person on
their own. On a self-hosted install there is usually one. On a hosted
instance each customer gets their own, and no workspace can see that
another exists.

- A workspace owns everything in it: connections, agents, workflows,
  runs, the audit log, usage and credits.
- A user belongs to one workspace, through a membership. Someone with
  a personal workspace and a company one has two logins, with two
  emails.
- The instance admin (whoever installed Werker) manages the instance
  and its workspaces. Setup creates the first workspace.
- Connections exist at two levels:
  - **Instance:** the operator's providers and sandboxes, shared with
    workspaces. This is how the cloud with included AI works.
  - **Workspace:** the workspace's own providers and sandboxes. This
    is how self-hosted installs and "Hosted, their keys" bring their
    own.
- Sandboxes are never shared between workspaces.

### Nesting

Workspaces are flat. Nesting only matters for a white-label agency
whose clients log in under the agency's brand; a nullable parent
workspace field on the organization would make that possible later.

## Roles and permissions (RBAC)

- Roles, resources and actions are fixed lists in code. A permission
  is `action:resource`, for example `update:connection`.
- Each role's permissions are written out, not computed from every
  combination, so a sensitive permission can be left off a role
  deliberately.
- A role belongs to a membership, not to a user: someone removed from
  one workspace and added to another starts with the role given there.
- Instance admin is a separate role above all workspaces: Better
  Auth's admin plugin, user role `admin` (everyone else has `user`).
  The first user added becomes one (`add_user_to_workspace`). Instance
  admins see Admin → Sandboxes, the settings the whole instance
  shares.
- `can()` answers a check; `assert_can()` refuses with 404, so a
  denied request does not reveal that the thing exists.
- `can_grant_role()` stops privilege escalation: a role can only be
  granted or removed by someone allowed to hold it, checked against
  both the new role and the person's current one.
- Checks go through one module. Comparing role names elsewhere can be
  rejected by the [boundary checker](guardrails.md).
- A workspace can adjust a role's permissions without a deploy; the
  top workspace role cannot be overridden.
- Audit events record the role and permission used
  ([audit log](observability.md#audit-log)).

Starting lists:

| List      | Values                                                             |
| --------- | ------------------------------------------------------------------ |
| Roles     | owner, admin, member, viewer                                       |
| Resources | member, agent, workflow, run, connection, settings, audit, billing |
| Actions   | view, create, update, delete, run, configure                       |

## Row-level security

The app checks permissions; Postgres row-level security (RLS) is the
second line, so a query that forgets its workspace filter still cannot
read another workspace's rows.

- Workspace-owned tables carry `workspace_id` and a policy such as
  `USING (workspace_id = current_setting('app.workspace_id')::uuid)`.
- Each transaction sets `app.workspace_id`.
- The app connects as a role that does not own the tables, because
  table owners bypass RLS unless it is forced.
- Workers claim runs across all workspaces from the
  [queue](database-and-events.md). That needs a narrow exception, such
  as a database function that claims a run and sets its workspace.

## What's built

Sign-in and workspaces use [Better Auth](https://www.better-auth.com)
(`packages/auth`) with email and password and its organization plugin.

- **Workspaces are organizations.** Better Auth's tables (`user`,
  `session`, `account`, `organization`, `member`, `invitation`) live
  in the `auth` schema, used by the `werker_auth` role. Werker's
  workspace-owned tables reference `auth.organization (id)`, and RLS
  on them works as before. `werker_app` cannot read the `auth` schema.
- **Sign-in:** email and password through Better Auth, from a
  SvelteKit form action; Better Auth's endpoints are mounted at
  `/api/auth`. Public sign-up is off: an operator adds users with
  `pnpm add-user --email <email> --workspace <slug> --role <role>`
  (password from `WERKER_USER_PASSWORD`). A new workspace is created
  with that user as its owner.
- **Dev sign-in:** under `vite dev` only, a request with no session is
  signed in as `auto-dev@werker.local`
  (`packages/core/src/access/dev-user.ts`), which is created if
  missing, so a database reset needs no new sign-up. `/sign-in` still
  shows the form.
- **One workspace per user:** a unique index on
  `auth.member ("userId")` (`001_schema.sql`). `current_user` in
  `packages/auth/src/session.ts` gives the one membership, or null.
  `add_workspace_member` and `add_user_to_workspace` refuse someone in
  another workspace without naming it. Being an instance admin adds no
  workspace. Better Auth's `session."activeOrganizationId"` is not
  read, and its `set-active` and `accept-invitation` endpoints are
  off.
- **Name:** `rename_workspace` in
  `packages/core/src/access/access.ts`, needing `configure:settings`,
  changes the organization's name, not the slug operator scripts use.
  Better Auth's `organization/update` is off. A new workspace's name
  is its slug. Two workspaces may have the same name.
- **What an instance shares today:** sandboxes only. Admin → Sandboxes
  (instance admins) sets where every workspace's sandboxes run,
  including the hosted providers' keys. Model and service keys belong
  to one workspace each; a key every workspace can use is not built.
- **Roles:** owner, admin, member and viewer, defined with Better
  Auth's access control in `packages/auth/src/access.ts`. Each role
  lists Better Auth's own organization permissions (members,
  invitations) plus Werker's resources, written out per role.
- **Role permissions per workspace:** Admin → Roles switches a
  permission on or off for admin, member or viewer. Only differences
  from the built-in lists are stored (`role_permission_overrides`,
  `packages/db/src/workspace/role-permissions.ts`); `current_user` in
  `packages/core/src/access/access.ts` loads them with the membership,
  so `has_permission` applies them on every check. Changing one needs
  `configure:settings`. The owner role cannot be changed, nobody
  changes their own role's permissions, and nobody switches a
  permission they do not hold (`can_edit_permission`).
- **API keys:** a key belongs to a membership (`api_keys`) and is
  deleted with it. Only its SHA-256 hash is kept
  (`packages/core/src/access/api-keys.ts`). `find_api_key` finds none
  that has expired, whose owner is banned, or whose member is in
  another workspace, and the owner's role is read again on each
  request. What accepts a key is in
  [API, CLI and MCP](api-and-cli.md).
- **Members:** `add_member`, `change_member_role` and `remove_member`
  in `packages/core/src/access/access.ts`, needing `create:member`,
  `update:member` and `delete:member`. `can_grant_role`
  (`packages/auth/src/access.ts`) limits both the role given and the
  member changed to roles at or below the actor's own. Nobody changes
  or removes themselves, so a workspace keeps an owner. Better Auth's
  own HTTP endpoints for inviting, removing, changing and leaving are
  switched off (`disabledPaths` in `packages/auth/src/auth.ts`),
  because they would skip a workspace's changes to its roles.
- **Web:** run pages and `/runs/<id>/events` require `view:run`; a
  denied permission is a 404.
- **Settings:** `WERKER_AUTH_SECRET` signs cookies and is required in
  production; `WERKER_AUTH_DATABASE_URL` and `ORIGIN` (Better Auth's
  base URL) are optional locally.
