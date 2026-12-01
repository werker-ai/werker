---
title: Self-hosting
description:
  What you need to run Werker on your own Linux server, how to
  install, back up and operate it, and what is not ready.
updated: 2026-12-01
aliases:
  [
    install,
    private VPS installation,
    Docker Compose,
    Coolify,
    backup,
    upgrade,
  ]
---

# Self-hosting

A private, single-server installation with Docker Compose, or a
deployment [on Coolify](#on-coolify). Neither is hardened.

## Requirements

- A Linux server with Docker Engine and Docker Compose v2.
- A copy of [the repository](https://github.com/werker-ai/werker).
- gVisor (`runsc`) registered as a Docker runtime for code execution.
  On Debian or Ubuntu the install script adds it (using `sudo`); on
  other distributions install it first. The install script requires it
  even if sandboxes will run on
  [Daytona or Docker Cloud Sandboxes](sandboxes.md#choosing-a-provider)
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

### A public domain instead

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
   Adding more people is in [users and access](users-and-access.md).
3. Open **Admin → Connections**, choose **Connect** on a model
   provider and paste its API key ([connections](connections.md)). The
   web app can store the key but not read it back.
4. Check **Admin → Models** for provider availability, then use
   **New** to describe some work.

The worker uses this server's Docker socket for gVisor sandboxes.
Sandbox networking starts disabled; resource and network settings are
under **Admin → Sandboxes**. Only the trusted worker receives the
Docker socket, never the generated-code containers.

Supported providers, credential handling and the classifier binding
are in [connections](connections.md).

## What runs

| Service     | What it does                                                                    |
| ----------- | ------------------------------------------------------------------------------- |
| `configure` | Runs once, generates the install's secrets and gives each service only its own. |
| `postgres`  | Postgres 17. No published port.                                                 |
| `migrate`   | Runs once, applies the database schema.                                         |
| `web`       | The web app. Listens on 127.0.0.1:5231.                                         |
| `worker`    | Runs the work and controls Docker for sandboxes.                                |
| `proxy`     | Optional Caddy reverse proxy, started only with `--domain`.                     |

## Which service holds which secret

`configure` generates every secret once and hands each service only
its own, on separate volumes:

- **web:** its database passwords, the session-signing secret, the
  setup code and a public key. It holds nothing that decrypts stored
  credentials.
- **worker:** its database password and the master key. Only the
  worker opens stored credentials, so **Test connection** and model
  checks run there; a test reports "No worker answered" when the
  worker is down
  ([how credentials are sealed](connections.md#how-keys-are-kept)).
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

## Data and backups

Persistent Docker volumes:

- `werker-selfhost_postgres`: accounts, connections, workflows and
  runs.
- `werker-selfhost_runs`: durable per-run SQLite files.
- `werker-selfhost_secrets`: generated database passwords,
  authentication secret, master key and setup code. Treat this volume
  as credentials.
- `werker-selfhost_projects`: the files agents keep
  ([projects](projects.md)).

Preserve **all four**. Losing the secrets volume loses access to
encrypted provider keys and the database. Do not use `down -v` unless
you intend to destroy the installation. The `secrets-web`,
`secrets-worker` and `secrets-postgres` volumes are copies rewritten
from `secrets` on every start; `caddy` holds certificates Caddy can
get again.

To back up, stop the services and archive the four volumes together:

```sh
docker compose -f deploy/compose.yaml stop
for volume in postgres runs secrets projects; do
  docker run --rm -v werker-selfhost_$volume:/from:ro -v "$PWD":/to \
    alpine tar czf /to/werker-$volume.tar.gz -C /from .
done
docker compose -f deploy/compose.yaml up -d
```

The archives contain every credential. Restoring is the reverse into
empty volumes of the same names; it has not been rehearsed, and there
is no scheduled backup. Since 2026-11-30 schema changes are numbered
migrations, applied on start. A database made before then is **not**
safely upgraded by rebuilding against later source, and upgrading an
install has not been rehearsed. Do not reset a populated installation
to work around that.

## On Coolify

How `werker.cloud` and `app.werker.cloud` are deployed (Coolify
4.7.10, 2026-11-30). No Dockerfile: Coolify builds the repository with
Railpack, through a GitHub App source. A push to `main` redeploys
both.

On a server with Docker 27.0.3 builds failed with
`netip.ParsePrefix("invalid Prefix")`; they worked after an upgrade to
29.10.1.

For both applications choose branch `main`, base directory `/` and
build pack **Railpack**. Coolify picks Docker Compose by itself,
because it finds the development `compose.yaml`.

| Setting           | App                                 | Public site (optional)               |
| ----------------- | ----------------------------------- | ------------------------------------ |
| Output type       | Web application                     | Web application                      |
| Port              | 3000                                | 3000                                 |
| Publish directory | none                                | none                                 |
| Build command     | `pnpm --filter @werkerai/web build` | `pnpm --filter @werkerai/site build` |
| Start command     | `pnpm start`                        | `pnpm --filter @werkerai/site start` |
| Persistent volume | `/app/data`                         | none                                 |

1. Add a PostgreSQL 17 database and **start it** before the first
   deployment of the app.
2. Add the app with the settings above, its domain and the volume. The
   volume holds run files and projects.
3. Add its environment variables:

   ```sh
   # Available at build time and at runtime
   ORIGIN=https://app.example.com
   # Build time: projects need Git in the running container
   RAILPACK_DEPLOY_APT_PACKAGES=git
   # Runtime. <HOST> is what follows the @ in the owner URL.
   WERKER_OWNER_DATABASE_URL=<Coolify's internal Postgres URL>
   WERKER_DATABASE_URL=postgresql://werker_app:<HEX 1>@<HOST>
   WERKER_AUTH_DATABASE_URL=postgresql://werker_auth:<HEX 2>@<HOST>?options=-c%20search_path%3Dauth
   WERKER_AUTH_SECRET=<BASE64 1>
   WERKER_SECRET_KEY=<BASE64 2>
   WERKER_SETUP_CODE=<HEX 3>
   WERKER_SANDBOX_NAMESPACE=prod
   # Optional: the public site's origin, for its page views
   WERKER_SITE_ORIGIN=https://example.com
   ```

   Each `<HEX>` is its own `openssl rand -hex 24`, each `<BASE64>` its
   own `openssl rand -base64 32`. `<HOST>` includes the port and
   database name, without any `?` part. `pnpm start` sets the two
   database users' passwords to the ones in these URLs.

4. Deploy, open `/setup` and enter `WERKER_SETUP_CODE` to create the
   first administrator.
5. In **Admin → Sandboxes** choose Daytona or Docker Cloud. The
   default is the server's Docker socket, which this container does
   not have.

Keep `WERKER_SECRET_KEY` outside Coolify as well: without it the
stored provider keys cannot be read.

Differences from the Docker install: web and worker run in one
container and both get every variable, including the master key and
the database owner's URL. `pnpm start` does not pass the stop signal
on, so a redeploy cuts off both. Volume names start with Coolify's
resource ID, so a recreated application starts with an empty volume.

## What is not ready

- **A complete AI run on a fresh install** has not been run with the
  install script. Install, first-administrator setup, and saving and
  testing a connection have. On Coolify a sandboxed run worked on
  2026-11-30.
- **Public HTTPS from the install script:** `--domain` has not issued
  a real certificate.
- **Upgrades and restore** have not been rehearsed, and there is no
  scheduled backup or automatic upgrade.
- **Account recovery:** there is no email or password recovery.
- **Postgres restarting** stops the web app and worker, instead of
  them reconnecting.
- **One worker machine only:** a run cannot move between machines.
- **Server size:** no minimum has been established. The tested VPS is
  Ubuntu 24.04 on ARM64 with 8 GB RAM.

`/api/health` is not proof that an AI run works. A first run still
needs a valid provider key, model access and, for code in Docker, a
working gVisor runtime.

The Docker installation gives its sandboxes, cleanup labels and
optional gateway their own names, so they do not collide with another
Werker worker on the same Docker host.
