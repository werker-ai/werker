---
title: Tenancy and access
aliases: [tenants, rbac, roles, permissions, row-level security, rls]
---

# Tenancy and access

Planned design; none of it is built yet. The starting lists below are
expected to grow as features need them.

## Tenants

- A tenant owns everything in it: connections, agents, workflows,
  runs, the audit log, usage and credits.
- Users join tenants through memberships. One user can belong to
  several tenants.
- The instance operator (whoever installed Werker) manages the
  instance and its tenants. Setup creates the first tenant.
- Connections exist at two levels:
  - **Instance:** the operator's providers and sandboxes, shared with
    tenants. This is how the cloud with included AI works.
  - **Tenant:** the tenant's own providers and sandboxes. This is how
    self-hosted and white-label customers bring their own.
- Sandboxes are never shared between tenants.

### Nesting

Tenants are flat. Nesting only matters for a white-label agency whose
clients log in under the agency's brand; `tenants.parent_tenant_id`
(nullable, unused at first) keeps that possible later.

## Roles and permissions (RBAC)

- Roles, resources and actions are fixed lists in code. A permission
  is `action:resource`, for example `update:connection`.
- Each role's permissions are written out, not computed from every
  combination, so a sensitive permission can be left off a role
  deliberately.
- A role belongs to a membership, not to a user: someone can be an
  admin in one tenant and a member in another.
- Instance operator is a separate role above all tenants.
- `can()` answers a check; `assert_can()` refuses with 404, so a
  denied request does not reveal that the thing exists.
- `can_grant_role()` stops privilege escalation: a role can only be
  granted or removed by someone allowed to hold it, checked against
  both the new role and the person's current one.
- Checks go through one module. Comparing role names elsewhere can be
  rejected by the [boundary checker](guardrails.md).
- Operators can adjust a role's permissions in the database without a
  deploy; the top tenant role cannot be overridden.
- Audit events record the role and permission used
  ([audit log](observability.md#audit-log)).

Starting lists:

| List      | Values                                                              |
| --------- | ------------------------------------------------------------------- |
| Roles     | owner, admin, member, viewer                                        |
| Resources | agent, workflow, run, connection, members, settings, audit, billing |
| Actions   | view, create, update, delete, run, configure                        |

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
