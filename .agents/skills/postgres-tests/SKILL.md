---
name: postgres-tests
# prettier-ignore
description: Use when testing a change to packages/db or a Postgres test, by running the *.postgres.test.ts files on throwaway Postgres containers.
---

# Postgres tests

The `*.postgres.test.ts` files in `packages/db/src` skip unless a flag
is set, and each needs its own disposable server. Never point them at
the development database (`werkerai-postgres-1` on port 54329).

## Most files: port 55440

Each case creates and drops its own database there, after loading
`packages/db/sql/001_schema.sql` itself.

```sh
docker run -d --rm --name werker-pg-test -e POSTGRES_DB=werker \
  -e POSTGRES_USER=werker -e POSTGRES_PASSWORD=werker \
  -p 127.0.0.1:55440:5432 postgres:17
until docker exec werker-pg-test pg_isready -U werker -d werker; do sleep 1; done
cd packages/db
WERKER_CONNECTIONS_PG_TEST=1 WERKER_PG_TEST_PORT=55440 \
  npx vitest run --no-file-parallelism src/*.postgres.test.ts src/versions/*.postgres.test.ts
docker stop werker-pg-test
```

`--no-file-parallelism` is needed: run together, the files clash
creating their databases on the one server and most fail.

## factory-rooms: port 55439, migrated

`factory-rooms.postgres.test.ts` uses a fixed database that must be
migrated first, and its own flag.

```sh
docker run -d --rm --name werker-pg-rooms -e POSTGRES_DB=werker \
  -e POSTGRES_USER=werker -e POSTGRES_PASSWORD=werker \
  -p 127.0.0.1:55439:5432 postgres:17
until docker exec werker-pg-rooms pg_isready -U werker -d werker; do sleep 1; done
POSTGRES_PORT=55439 pnpm --filter @werkerai/db migrate
cd packages/db && WERKER_FACTORY_PG_TEST=1 npx vitest run src/factory-rooms.postgres.test.ts
docker stop werker-pg-rooms
```

Stop the containers afterwards (`--rm` removes them).
