---
title: Tenancy and access
description:
  'How tenants, roles, permissions and row-level security are designed
  and built.'
updated: 2026-12-01
aliases: [tenants, rbac, roles, permissions, row-level security, rls]
---

# Tenancy and access

[What's built](#whats-built) lists the parts that work; the rest is
the design they follow. Adding people and changing roles in the app is
in [users and access](../users-and-access.md).

## Tenants

A tenant is a private workspace: a company with several users, or one
person on their own. On a self-hosted install there is usually one. On
a hosted instance each customer gets their own, and no tenant can see
that another exists.

- A tenant owns everything in it: connections, agents, workflows,
  runs, the audit log, usage and credits.
- A user belongs to one tenant, through a membership. Someone with a
  personal workspace and a company one has two logins, with two
  emails.
- The instance admin (whoever installed Werker) manages the instance
  and its tenants. Setup creates the first tenant.
- Connections exist at two levels:
  - **Instance:** the operator's providers and sandboxes, shared with
    tenants. This is how the cloud with included AI works.
  - **Tenant:** the tenant's own providers and sandboxes. This is how
    self-hosted installs and "Hosted, their keys" bring their own.
- Sandboxes are never shared between tenants.

### Nesting

Tenants are flat. Nesting only matters for a white-label agency whose
clients log in under the agency's brand; a nullable parent tenant
field on the organization would make that possible later.

## Roles and permissions (RBAC)

- Roles, resources and actions are fixed lists in code. A permission
  is `action:resource`, for example `update:connection`.
- Each role's permissions are written out, not computed from every
  combination, so a sensitive permission can be left off a role
  deliberately.
- A role belongs to a membership, not to a user: someone removed from
  one tenant and added to another starts with the role given there.
- Instance admin is a separate role above all tenants: Better Auth's
  admin plugin, user role `admin` (everyone else has `user`). The
  first user added becomes one (`add_user_to_tenant`). Instance admins
  see Admin → Sandboxes, the settings the whole instance shares.
- `can()` answers a check; `assert_can()` refuses with 404, so a
  denied request does not reveal that the thing exists.
- `can_grant_role()` stops privilege escalation: a role can only be
  granted or removed by someone allowed to hold it, checked against
  both the new role and the person's current one.
- Checks go through one module. Comparing role names elsewhere can be
  rejected by the [boundary checker](guardrails.md).
- A tenant can adjust a role's permissions without a deploy; the top
  tenant role cannot be overridden.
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
second line, so a query that forgets its tenant filter still cannot
read another tenant's rows.

- Tenant-owned tables carry `tenant_id` and a policy such as
  `USING (tenant_id = current_setting('app.tenant_id')::uuid)`.
- Each transaction sets `app.tenant_id`.
- The app connects as a role that does not own the tables, because
  table owners bypass RLS unless it is forced.
- Workers claim runs across all tenants from the
  [queue](database-and-events.md). That needs a narrow exception, such
  as a database function that claims a run and sets its tenant.

## What's built

Sign-in and tenancy use [Better Auth](https://www.better-auth.com)
(`packages/auth`) with email and password and its organization plugin.

- **Tenants are organizations.** Better Auth's tables (`user`,
  `session`, `account`, `organization`, `member`, `invitation`) live
  in the `auth` schema, used by the `werker_auth` role. Werker's
  tenant-owned tables reference `auth.organization (id)`, and RLS on
  them works as before. `werker_app` cannot read the `auth` schema.
- **Sign-in:** email and password through Better Auth, from a
  SvelteKit form action; Better Auth's endpoints are mounted at
  `/api/auth`. Public sign-up is off: an operator adds users with
  `pnpm add-user --email <email> --tenant <slug> --role <role>`
  (password from `WERKER_USER_PASSWORD`). A new tenant is created with
  that user as its owner.
- **Dev sign-in:** under `vite dev` only, a request with no session is
  signed in as `auto-dev@werker.local`
  (`packages/core/src/dev-user.ts`), which is created if missing, so a
  database reset needs no new sign-up. `/sign-in` still shows the
  form.
- **One tenant per user:** a unique index on `auth.member ("userId")`
  (`004_one_tenant.sql`). `current_user` in
  `packages/auth/src/session.ts` gives the one membership, or null.
  `add_tenant_member` and `add_user_to_tenant` refuse someone in
  another tenant without naming it. Being an instance admin adds no
  tenant. Better Auth's `session."activeOrganizationId"` is not read,
  and its `set-active` and `accept-invitation` endpoints are off.
- **Name:** `rename_tenant` in `packages/core/src/access.ts`, needing
  `configure:settings`, changes the organization's name, not the slug
  operator scripts use. Better Auth's `organization/update` is off. A
  new tenant's name is its slug. Two tenants may have the same name.
- **What an instance shares today:** sandboxes only. Admin → Sandboxes
  (instance admins) sets where every tenant's sandboxes run, including
  the hosted providers' keys. Model and service keys belong to one
  tenant each; a key every tenant can use is not built.
- **Roles:** owner, admin, member and viewer, defined with Better
  Auth's access control in `packages/auth/src/access.ts`. Each role
  lists Better Auth's own organization permissions (members,
  invitations) plus Werker's resources, written out per role.
- **Role permissions per tenant:** Admin → Roles switches a permission
  on or off for admin, member or viewer. Only differences from the
  built-in lists are stored (`role_permission_overrides`,
  `packages/db/src/role-permissions.ts`); `current_user` in
  `packages/core/src/access.ts` loads them with the membership, so
  `has_permission` applies them on every check. Changing one needs
  `configure:settings`. The owner role cannot be changed, nobody
  changes their own role's permissions, and nobody switches a
  permission they do not hold (`can_edit_permission`).
- **Members:** `add_member`, `change_member_role` and `remove_member`
  in `packages/core/src/access.ts`, needing `create:member`,
  `update:member` and `delete:member`. `can_grant_role`
  (`packages/auth/src/access.ts`) limits both the role given and the
  member changed to roles at or below the actor's own. Nobody changes
  or removes themselves, so a tenant keeps an owner. Better Auth's own
  HTTP endpoints for inviting, removing and changing members are
  switched off (`disabledPaths` in `packages/auth/src/auth.ts`),
  because they would skip a tenant's changes to its roles.
- **Web:** run pages and `/runs/<id>/events` require `view:run`; a
  denied permission is a 404.
- **Settings:** `WERKER_AUTH_SECRET` signs cookies and is required in
  production; `WERKER_AUTH_DATABASE_URL` and `ORIGIN` (Better Auth's
  base URL) are optional locally.
