# @werkerai/db

Postgres access for Werker: the only package that uses `pg`.

- `create_db(url)`: a connection pool, `with_tenant()` transactions
  scoped by row-level security, and `listen()` on a shared `LISTEN`
  connection that reconnects and tells handlers when notifications may
  have been missed.
- `insert_connection`: a sealed secret and its connection in one
  transaction; the database never receives a plaintext key.
- Run queries: claiming, leases, finishing, run events, listing.
- `sql/`: migrations, applied in order by `pnpm db:migrate`.
- `pnpm db:seed` creates two development tenants (add their
  connections with `pnpm connect`); `pnpm db:rls-check` checks tenant
  isolation.

Migrations and seeds run as the database owner; everything else
connects as the restricted `werker_app` role.
