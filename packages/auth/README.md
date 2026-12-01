# @werkerai/auth

Sign-in, sessions, workspaces and roles, using
[Better Auth](https://www.better-auth.com). The only package that uses
`better-auth`.

- `create_auth`: email and password (public sign-up is off; an
  operator adds users) and the organization plugin. An organization is
  a Werker workspace. IDs are UUIDs.
- `roles`, `role_can`: Werker's resources added to Better Auth's
  access control, with each role's permissions written out
  (`src/access.ts`).
- `sign_in_email`, `sign_out`: return the cookies to set, for a
  SvelteKit form action.
- `current_user`: the session's user and their membership.
- `add_user_to_workspace`: the operator's add-user action. A user is
  in one workspace; someone in another is refused.
- `pnpm --filter @werkerai/auth schema-sql` prints the SQL Better Auth
  needs, compared with the database; paste it into `packages/db/sql`
  after changing auth options or upgrading.

Better Auth connects as the `werker_auth` role to the `auth` schema;
the app role `werker_app` cannot read those tables.
