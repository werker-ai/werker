# @werkerai/db

Postgres access for Werker: the only package that uses `pg`.

- `create_db(url)`: a connection pool, `with_tenant()` transactions
  scoped by row-level security, and `listen()` on a shared `LISTEN`
  connection that reconnects and tells handlers when notifications may
  have been missed.
- `insert_connection`: a sealed secret and its connection in one
  transaction; the database never receives a plaintext key.
- Run queries: claiming, leases, finishing, pausing for input and
  answering, run events, listing.
- Step results (`run-results.ts`): each step's report and the files it
  kept.
- Agent queries (`agents.ts`): listing, reading, editing an agent, and
  its equipment.
- Workflow queries (`workflows.ts`): listing, reading, replacing a
  workflow's steps, and a saved workflow as a run snapshot.
- `generated-workflow.ts`: saving what a run's generator defined.
- `sandbox-images.ts`: the images a sandbox can start from, the probes
  workers take and record of them, and which image a run starts from.
- `totals/`: each run's stored totals (`write.ts`), and the metrics
  per piece of work (`metrics.ts`) and the costs (`costs.ts`) read
  from them.
- `sql/`: migrations, applied in order by `pnpm db:migrate`.
- `create_auth_pool(url)`: the pool Better Auth uses, as the
  `werker_auth` role with `search_path=auth`.
- `pnpm db:rls-check` checks tenant isolation, and that `werker_app`
  cannot read Better Auth's tables.

Better Auth's tables live in the `auth` schema; Werker's tenant-owned
tables reference `auth.organization (id)`. Migrations run as the
database owner; Werker's queries connect as the restricted
`werker_app` role.
