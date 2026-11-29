---
title: Tenancy and access
aliases: [tenants, rbac, roles, permissions, row-level security, rls]
---

# Tenancy and access

[What's built](#whats-built) lists the parts that work; the rest is
planned design. The starting lists below will grow.

## Tenants

A tenant is a private workspace: a company with several users, or one
person on their own. On a self-hosted install there is usually one. On
a hosted instance each customer gets their own, and no tenant can see
that another exists.

- A tenant owns everything in it: connections, agents, workflows,
  runs, the audit log, usage and credits.
- Users join tenants through memberships. One user can belong to
  several tenants.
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
- A role belongs to a membership, not to a user: someone can be an
  admin in one tenant and a member in another.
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
- **Active tenant:** the session's active organization (Better Auth's
  `organization/set-active`), or the user's first.
- **The tenant list** at the top of the sidebar shows only the tenants
  the signed-in user is a member of (`current_user` in
  `packages/auth/src/session.ts`). Being an instance admin adds none.
  Someone in one tenant sees one name there.
- **What an instance shares today:** sandboxes only. Admin → Sandboxes
  (instance admins) sets where every tenant's sandboxes run, including
  the hosted providers' keys. Model and service keys belong to one
  tenant each; a key every tenant can use is not built.
- **A new tenant** is created only from the command line
  (`pnpm add-user`); the web app has no screen for it.
- **Roles:** owner, admin, member and viewer, defined with Better
  Auth's access control in `packages/auth/src/access.ts`. Each role
  lists Better Auth's own organization permissions (members,
  invitations) plus Werker's resources, written out per role.
- **Role permissions per tenant:** Admin → Roles switches a permission
  on or off for admin, member or viewer. Only differences from the
  built-in lists are stored (`role_permission_overrides`,
  `packages/db/src/role-permissions.ts`); `current_user` in
  `packages/core/src/access.ts` loads them with each membership, so
  `has_permission` applies them on every check. Changing one needs
  `configure:settings`. The owner role cannot be changed, nobody
  changes their own role's permissions, and nobody switches a
  permission they do not hold (`can_edit_permission`).
- **Audit:** changes to members, roles and connections, sign-ins and
  sign-outs (and failed sign-ins of a known email) are recorded with
  who made them, and shown in Admin → Audit to roles with `view:audit`
  ([audit log](observability.md#audit-log)).
- **Members:** Admin → Members adds a person by email (creating their
  user with a password the admin types, since Werker sends no email),
  changes a role and removes a member: `add_member`,
  `change_member_role` and `remove_member` in
  `packages/core/src/access.ts`, needing `create:member`,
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

Open work: instance connections for model and service keys
([#10](https://github.com/werker-ai/werker/issues/10)); creating a
tenant from the web app, public sign-up and inviting members by email
([#32](https://github.com/werker-ai/werker/issues/32)); a member
changing their own password and managing instance admins from the app
([#33](https://github.com/werker-ai/werker/issues/33)); the boundary
check against comparing role names
([#34](https://github.com/werker-ai/werker/issues/34)); the role and
permission used on each audit event
([#24](https://github.com/werker-ai/werker/issues/24)); a parent
tenant field for nested white-label tenants
([#35](https://github.com/werker-ai/werker/issues/35)).
