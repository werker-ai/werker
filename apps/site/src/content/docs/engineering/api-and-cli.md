---
title: API and CLI
description:
  How operations are shared by the app, the HTTP API and the CLI, and
  how API keys are checked.
updated: 2026-12-01
aliases: [operations, http api, api keys, werker command, cli]
---

# API and CLI

How operations are shared by the app, the HTTP API and the CLI. What a
person does with them is in [the CLI](../cli.md) and
[API keys](../users-and-access.md#api-keys).

## Operations

An operation (`packages/core/src/operations/`) is one thing a person
can do: its name, kind, input (valibot), permission, audit and the use
case it calls. `operate` has each by name for the app's remotes;
`operations` lists them for callers that name one.

- **Kinds:** `read`, `write` and `answer`. A key is checked against
  the kind first, then its owner's role against the permission. A
  session is checked against the role only.
- **Not found:** a missing permission answers as if the thing were not
  there, as the app does.
- **Errors:** `OperationError` (`not_found`, `refused`, `conflict`,
  `invalid`), or a use case's `TypeError`, which is the caller's
  mistake.
- **In the app:** remotes call `run` or `run_form`
  (`apps/app/src/lib/server/operations.ts`) and keep form parsing,
  redirects and refreshes. Remotes for what is not an operation, such
  as connections, members and factory teams, check and record for
  themselves.

## HTTP API

Routes are in `apps/app/src/routes/api/v1/`; `with_api_key`
(`apps/app/src/lib/server/api.ts`) answers each.

| Request                              | Answers                               |
| ------------------------------------ | ------------------------------------- |
| `GET /api/v1`                        | Who the key acts as                   |
| `GET /api/v1/operations`             | Every operation, input as JSON Schema |
| `POST /api/v1/<operation>`           | What the operation gives              |
| `GET /api/v1/runs/<id>/files/<file>` | A run's file, as a download           |
| `GET /api/v1/projects/<id>/download` | A project, as a zip                   |

- A key comes as `Authorization: Bearer`. A session is never accepted,
  and a key never opens a page: `hooks.server.ts` reads no session for
  these paths.
- Every response has `werker-api-version`. The CLI refuses another
  version, since an install and a CLI are updated apart.
- `werker-client` is how a client names itself, for the audit log. It
  is not proof.
- There is no rate limit.

## CLI

`apps/cli` (citty) depends only on `@werkerai/domain`, which `vp pack`
bundles. It prints nothing an agent wrote without removing control
characters, writes downloads to the current folder by base name, and
follows no redirect.

`pnpm release:cli` builds and publishes it, by hand. Versions come
from changesets; every other package is private.
