---
name: postgres-tests
# prettier-ignore
description: Use when testing a change to packages/db or writing or running a *.postgres.test.ts file, with `pnpm test:postgres`.
---

# Postgres tests

```sh
pnpm test:postgres                          # every *.postgres.test.ts
pnpm test:postgres packages/db/src/usage    # only files matching the argument
```

- One command from the repo root. It starts its own throwaway Postgres
  container, migrates a template database, runs the tests one file at
  a time and removes the container. Never use the development database
  (`werkerai-postgres-1`, port 54329).
- Without `WERKER_PG_TEST_URL` (set by that command) the tests skip,
  so a plain `vp test` run does not touch Postgres.

## Writing a test

Use the helpers in `packages/db/src/testing.ts`:

```ts
import { pg_test, test_database } from './testing.ts';

pg_test(
	'what it shows',
	async () => {
		const { owner, db, drop } = await test_database();

		try {
			// owner: table owner, no row-level security. db: the app role.
		} finally {
			await drop();
		}
	},
	30_000,
);
```

- `pg_test` is `test`, or `test.skip` when no test server is set.
- `test_database()` copies a fresh, migrated database for the test.
  `owner_url` and `app_url` are returned if a URL is needed.
- A test creates its own workspaces and rows and must not depend on
  another file's data.
