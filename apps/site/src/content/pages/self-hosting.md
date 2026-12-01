---
title: Self-hosting Werker
description:
  What you need to run Werker on your own Linux server with Docker
  Compose, what the install does, and what is not ready.
updated: 2026-12-01
---

You can run Werker on one Linux server (a VPS or bare metal) with
Docker Compose, using one install script. It is a private,
single-server install of a spike: the install, the first-administrator
setup and saving and testing a provider key have been run end to end,
but a complete AI run on a fresh install has not. Werker's own
instance is live over HTTPS on Coolify, a separate way to deploy it.

## What you need

- A Linux server with Docker Engine and Docker Compose v2.
- gVisor (`runsc`) registered as a Docker runtime. On Debian or Ubuntu
  the install script installs it, using `sudo`. On other
  distributions, install it first. The script requires gVisor even if
  you later choose Daytona or Docker Cloud Sandboxes for sandboxes.
- An AI provider account and API key. You add the key in the web app
  after setup, not during the install.
- Internet access for the first build.

Node and pnpm run inside the image and are not needed on the host. No
provider keys or `.env` files are copied into the image. Minimum
server sizing has not been established.

## What the install does

```sh
deploy/install.sh
```

The script is safe to run again. In order, it:

1. Checks that the host is Linux, and that Docker, Docker Compose v2
   and access to the Docker daemon are present.
2. Installs gVisor if Docker has no `runsc` runtime (Debian or Ubuntu
   only), or stops with an error.
3. Writes the domain to `deploy/.env` if you passed `--domain`. The
   file holds no secrets.
4. Runs `docker compose -f deploy/compose.yaml up -d --build`.
5. Waits for the web app's health check, then prints how to reach it
   and your setup code.

You do not write a `.env` file or generate secrets. The install
generates every secret once and keeps it. It does not seed a
development user.

## What runs

| Service     | What it does                                                                    |
| ----------- | ------------------------------------------------------------------------------- |
| `configure` | Runs once, generates the install's secrets and gives each service only its own. |
| `postgres`  | Postgres 17. No published port.                                                 |
| `migrate`   | Runs once, applies the database schema.                                         |
| `web`       | The web app, built for one fixed address. Listens on 127.0.0.1:5231.            |
| `worker`    | Runs the work and controls Docker for sandboxes.                                |
| `proxy`     | Optional Caddy reverse proxy, started only with `--domain`.                     |

Postgres is the only data store apart from the worker's durable run
files (one SQLite file per run). An exited status with code 0 on
`configure` and `migrate` is normal.

The web app holds a public key and your database passwords and cannot
decrypt stored provider keys. Only the worker holds the master key.
See [/security](/security).

## Reaching the app

The app listens only on 127.0.0.1:5231 on the server. Keep this tunnel
running on your own computer:

```sh
ssh -N -L 127.0.0.1:5231:127.0.0.1:5231 your-server
```

Then open `http://localhost:5231`. Use that exact host and port: the
web image is built with it as the sign-in origin.

For public HTTPS, pass a domain:

```sh
deploy/install.sh --domain werker.example.com
```

This builds the web image for that domain and starts Caddy, which gets
and renews the certificate. It needs a DNS record pointing at the
server and free ports 80 and 443. If the server already runs a reverse
proxy, route the domain to 127.0.0.1:5231 there instead. This option
has only been checked as far as the Compose configuration. No
certificate has been issued with it.

## First use

1. Get the setup code. The install script prints it, and you can print
   it again:

```sh
docker compose -f deploy/compose.yaml exec web node deploy/start.ts setup-code
```

2. Enter the code on the setup screen and choose an email and
   password. This creates the first instance administrator and a
   workspace. Setup closes once an account exists. Public sign-up
   stays off.
3. Open Admin → Connections, choose Connect on a model provider and
   paste its API key. The web app can store the key but not read it
   back.
4. Check Admin → Models, then use New to describe some work.

Provider adapters are OpenAI, Anthropic, Google Gemini, OpenRouter,
Mistral, Groq, xAI, Fireworks and TypeSafe. Only OpenAI and Fireworks
have been used with a real key. The same screen connects GitHub
tokens, HTTP APIs and remote MCP servers, with direct keys or tokens
only, not OAuth.

## Where sandboxes run

Each run gets its own sandbox. You choose where they run in Admin →
Sandboxes:

- Docker with gVisor on the same server. The worker uses the server's
  Docker socket. Sandbox networking starts disabled.
- Daytona, with a Daytona API key.
- Docker Cloud Sandboxes, with a Docker ID and access token.

See [/security](/security) for what each has been tested with.

## Data, storage and backups

Three Docker volumes hold your data:

- `werker-selfhost_postgres`: accounts, connections, workflows and
  runs.
- `werker-selfhost_runs`: the durable per-run SQLite files.
- `werker-selfhost_secrets`: generated database passwords, the
  authentication secret, the master key and the setup code. Treat it
  as credentials.

Keep all three. Losing the secrets volume loses access to the
encrypted provider keys and the database. Do not run
`docker compose down -v` unless you mean to destroy the install. The
`secrets-web`, `secrets-worker` and `secrets-postgres` volumes are
copies rewritten from `secrets` on every start, and `caddy` holds
certificates Caddy can get again.

To back up, stop the services and archive the three volumes together:

```sh
docker compose -f deploy/compose.yaml stop
for volume in postgres runs secrets; do
  docker run --rm -v werker-selfhost_$volume:/from:ro -v "$PWD":/to \
    alpine tar czf /to/werker-$volume.tar.gz -C /from .
done
docker compose -f deploy/compose.yaml up -d
```

The archives contain every credential. Restoring means unpacking them
into empty volumes of the same names. That has not been rehearsed, and
there is no scheduled backup.

To check or restart the services, use
`docker compose -f deploy/compose.yaml ps`,
`logs --tail=100 web worker`, `restart web worker`, `stop` and
`up -d`.

## Where it has been tested

The tested server is a VPS running Ubuntu 24.04 on ARM64 with 8 GB of
RAM. The health endpoint is not proof that an AI run works: a first
run also needs a valid provider key, model access and, for code
execution in Docker, a working gVisor runtime.

## What is not ready

- Public HTTPS from the install script: the `--domain` option has not
  issued a real certificate.
- Upgrades: there are no automatic upgrades. Since 2026-11-30 schema
  changes are numbered migrations, applied on start. A database made
  before then is not safely upgraded by rebuilding, and upgrading an
  install has not been rehearsed. Do not reset a populated install to
  work around it.
- Restore: backup is a manual archive, restore has not been rehearsed,
  and nothing runs on a schedule.
- Account recovery: there is no email or password recovery.
- A complete AI run on a fresh install has not been run.
- The web app and worker stop when Postgres restarts, instead of
  reconnecting.
- Runs cannot move between worker machines, so more than one worker
  machine is not supported.
- Little backend testing is automated: row-level security, the worker,
  sandboxes and schedules were tested by hand.
- Minimum server sizing is unknown.
