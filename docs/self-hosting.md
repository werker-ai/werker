---
title: Self-hosting
aliases: [install, private VPS installation]
---

# Self-hosting

This is a private, single-server installation of the current spike. It
is not a hardened public deployment.

## Requirements

- A Linux server with Docker Engine and Docker Compose.
- A copy of this repository.
- gVisor (`runsc`) registered as a Docker runtime for code execution.
  On Debian or Ubuntu the install script adds it (using `sudo`); on
  other distributions install it first. The install script requires it
  even if sandboxes will run on
  [Daytona](sandboxes.md#whats-built-daytona-hosted) or
  [Docker Cloud Sandboxes](sandboxes.md#whats-built-docker-cloud-sandboxes-hosted)
  instead (chosen later in Admin → Sandboxes).
- An AI provider account and API key, added in the web app after
  setup.

Node and pnpm run inside the image; they are not required on the host.
The first build needs internet access. No provider keys or local
`.env` files are copied into the image.

## Install

From the repository directory on the server:

```sh
deploy/install.sh
```

The script checks Docker, installs gVisor if Docker has no `runsc`
runtime, runs `docker compose -f deploy/compose.yaml up -d --build`,
waits for the web app and prints how to reach it and the setup code.
It is safe to run again, and running the compose command yourself does
the same without the checks.

The build generates and retains internal secrets, starts Postgres,
applies the schema, replaces development database passwords, and
starts the web app and worker. It does not seed a development user.

The web listener is bound to **127.0.0.1:5231**, not a public
interface. There are no DNS, reverse proxy or existing website
changes. Postgres has no published port.

From your own computer, keep this tunnel running:

```sh
ssh -N -L 127.0.0.1:5231:127.0.0.1:5231 your-server
```

Open **http://localhost:5231**. Use that exact hostname and port: this
recipe configures them as the authentication origin and builds the web
image for that origin.

### A public domain instead (not yet tested)

```sh
deploy/install.sh --domain werker.example.com
```

This builds the web image for `https://werker.example.com` and starts
a Caddy container that gets and renews the certificate. It needs a DNS
record for the domain pointing at the server, and ports 80 and 443
free: a server already running a reverse proxy (Coolify, Traefik,
nginx) should route the domain to `127.0.0.1:5231` there instead. The
domain is remembered in `deploy/.env`, which holds no secrets. This
path has only been checked as far as the compose configuration; no
certificate has been issued with it yet.

## First use

1. Get your setup code on the server (the install script prints it):

   ```sh
   docker compose -f deploy/compose.yaml exec web node deploy/start.ts setup-code
   ```

2. Enter it on the setup screen and choose your email and password.
   This creates the first instance administrator and a workspace.
   Setup closes once an account exists; public signup remains off.
3. Open **Admin → Connections**, choose **Connect** on a model
   provider and paste its API key. The key is encrypted in Postgres;
   the web app can store it but not read it back.
4. Check **Admin → Models** for provider availability, then use
   **New** to describe some work.

The worker uses this server's Docker socket for gVisor sandboxes.
Sandbox networking starts disabled; resource and network settings are
under **Admin → Sandboxes**. Only the trusted worker receives the
Docker socket, never the generated-code containers.

Supported model provider adapters currently are OpenAI, Anthropic,
Google Gemini, OpenRouter, Mistral, Groq, xAI, Fireworks and TypeSafe.
The same Connections screen supports GitHub tokens, HTTP APIs and
remote MCP servers, with test, edit/reconnect and disconnect actions.
See [integration onboarding](integrations.md) for credential handling,
sandbox Git access and the remaining integration gaps. The first
OpenAI or TypeSafe connection is also bound as the workspace's
classifier (`classify@1`); changing that binding later still needs the
operator CLI, because the capability-binding UI is missing.

## Which service holds which secret

`configure` generates every secret once and hands each service only
its own, on separate volumes:

- **web:** its database passwords, the session-signing secret, the
  setup code and a public key. It encrypts connection credentials with
  that key and holds nothing that decrypts them.
- **worker:** its database password and the master key. Only the
  worker opens stored credentials, so **Test connection** and model
  checks run there; a test reports "No worker answered" when the
  worker is down.
- **postgres:** its own password.
- **configure** and **migrate**, which run and exit: all of them.

## Operations

```sh
docker compose -f deploy/compose.yaml ps
docker compose -f deploy/compose.yaml logs --tail=100 web worker
docker compose -f deploy/compose.yaml restart web worker
docker compose -f deploy/compose.yaml stop
docker compose -f deploy/compose.yaml up -d
```

Docker restarts the long-running services after a reboot. The
`configure` and `migrate` containers are one-time jobs; an exited
status with code 0 is normal.

Persistent Docker volumes:

- `werker-selfhost_postgres`: accounts, connections, workflows and
  runs.
- `werker-selfhost_runs`: durable per-run SQLite files.
- `werker-selfhost_secrets`: generated database passwords,
  authentication secret, master key and setup code. Treat this volume
  as credentials.

Preserve **all three**. Losing the secrets volume loses access to
encrypted provider keys and the database. Do not use `down -v` unless
you intend to destroy the installation. The `secrets-web`,
`secrets-worker` and `secrets-postgres` volumes are copies rewritten
from `secrets` on every start; `caddy` holds certificates Caddy can
get again.

To back up, stop the services and archive the three volumes together:

```sh
docker compose -f deploy/compose.yaml stop
for volume in postgres runs secrets; do
  docker run --rm -v werker-selfhost_$volume:/from:ro -v "$PWD":/to \
    alpine tar czf /to/werker-$volume.tar.gz -C /from .
done
docker compose -f deploy/compose.yaml up -d
```

The archives contain every credential. Restoring is the reverse into
empty volumes of the same names; it has not been rehearsed, and there
is no scheduled backup. The database schema is still squashed into
`001_schema.sql`; rebuilding against later source does **not** safely
upgrade an existing database. Do not reset a populated installation to
work around that.

## Current limits

This recipe does not provide email/password recovery or automatic
upgrades, and its public-domain option is untested. Minimum server
sizing has not been established. The tested VPS is Ubuntu 24.04 on
ARM64 with 8 GB RAM.

`/api/health` is not proof that an AI run works. A successful first
run still depends on a valid provider key, model access and, for code
execution, a working gVisor runtime. Install, first-administrator
setup, and saving and testing a connection have been run end to end; a
complete AI run on a fresh install has not.

The Docker installation gives its sandboxes, cleanup labels and
optional egress gateway an installation-specific namespace, so they do
not collide with an existing Werker worker on the same Docker host.
