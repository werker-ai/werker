---
title: Sandboxes
aliases:
  [
    sandbox adapters,
    gvisor,
    daytona,
    microvm,
    firecracker,
    microsandbox,
    docker cloud sandboxes,
    sbx,
  ]
---

# Sandboxes

Where agent code runs. Three adapters are built:
[Docker with gVisor](#whats-built-docker-with-gvisor) on the
operator's own host, and two that host the sandboxes:
[Daytona](#whats-built-daytona-hosted) and
[Docker Cloud Sandboxes](#whats-built-docker-cloud-sandboxes-hosted).
Other adapters are planned ([Not built](#not-built)).

## Why sandbox

Code that agents write and run is treated as untrusted, even when the
agent that built them meant no harm. Text an agent reads can steer it
(prompt injection), generated code can be wrong, and packages it
installs can be malicious. A sandbox limits what any of these can
reach.

## A sandbox is a connection

A sandbox provider is a [connection](capabilities.md) with an adapter,
like an AI provider. The operator chooses which adapters a server
uses: hosted (Daytona, Docker Cloud Sandboxes) or local on the server
(gVisor).

## Every run gets its own sandbox

Each run executes in its own sandbox, created for the run and deleted
after it. Nothing a run generates executes in the worker process.

- **Code Mode is not a sandbox.** QuickJS isolates the program an
  agent writes, but the tools that program calls run wherever they are
  implemented. A tool implemented in the worker acts with the worker's
  authority: every tenant's rows and, through `WERKER_SECRET_KEY`,
  every tenant's keys. So tools that run code, touch files, or reach
  the network run inside the run's sandbox.
- **What stays outside:** the worker keeps what must be trusted and
  durable: the queue claim, durable run state, model calls with the
  tenant's keys, and writing run events. Tools that must act outside
  the sandbox (for example calling a provider with a stored key) are
  scoped to the run's tenant and capability, and recorded in the
  [audit log](observability.md#audit-log).
- **Credentials:** keys never enter a sandbox. The sandbox gets a
  reference to a secret; a proxy outside the sandbox swaps the
  reference for the key on the outgoing call, only for the run's
  tenant and capability
  ([the gateway](#network-and-key-references-the-gateway)).
- **A compromised step is not a compromised app:** whatever runs in
  the sandbox can be thrown away with it.
- **Run state belongs to the tenant, not the sandbox.** Durable run
  state (steps, outputs, conversation history) lives in Werker's
  storage, owned by the run's tenant. A sandbox gets only what a step
  needs and returns its outputs, so a compromised step cannot rewrite
  the run's history, and the sandbox stays disposable.
- **The agent loop runs in the worker.** The Pi harness runs outside
  the sandbox and sends code and tool calls into it; nothing is synced
  back out.

Gap: durable run state is a SQLite file per run on the worker's disk
(`data/runs/<id>.sqlite`). It is not yet held to its tenant the way
Postgres rows are by row-level security.

## Options

| Option                                                 | Isolation                             | Needs                                      |
| ------------------------------------------------------ | ------------------------------------- | ------------------------------------------ |
| Docker with gVisor (`runsc`)                           | User-space kernel intercepts syscalls | Docker; no KVM                             |
| [microsandbox](https://microsandbox.dev)               | microVM with its own kernel (libkrun) | `/dev/kvm`; single host, rootless          |
| Firecracker                                            | microVM with its own kernel           | `/dev/kvm`; images, networking built by us |
| [E2B infrastructure](https://github.com/e2b-dev/infra) | Firecracker microVMs                  | Terraform, Nomad, Consul; cluster          |
| Hosted (Daytona, Docker Cloud Sandboxes, E2B)          | Provider's                            | Account and usage charges                  |

- gVisor is stronger than plain containers but weaker than a separate
  kernel, and slows syscall-heavy work.
- Firecracker is a primitive: using it directly means building what
  microsandbox and E2B already provide.
- Most VPS plans do not expose `/dev/kvm`, so gVisor is the option
  that works on them. Bare-metal and dedicated servers, and clouds
  with nested virtualisation, can run microVMs.
- Docker's local sandboxes (`sbx`) also need `/dev/kvm`
  ([install requirements](https://docs.docker.com/ai/sandboxes/install/)),
  so they do not run on a VPS either. Only Docker's hosted Cloud
  Sandboxes are built.

Checking a host (read-only):

```sh
uname -m                 # architecture
systemd-detect-virt      # "none" on bare metal
ls -l /dev/kvm           # present: microVMs possible
docker info --format '{{range $k, $v := .Runtimes}}{{$k}} {{end}}'
command -v runsc         # gVisor installed
```

## What the built providers support

| Feature                 | Docker with gVisor                                                             | Daytona                                  | Docker Cloud Sandboxes                            |
| ----------------------- | ------------------------------------------------------------------------------ | ---------------------------------------- | ------------------------------------------------- |
| Where sandboxes run     | The operator's Docker host (`ssh://user@host` or a forwarded `unix://` socket) | Daytona's cloud                          | Docker's cloud                                    |
| Credential              | None (SSH)                                                                     | Daytona API key                          | Docker ID and personal access token               |
| Adapter                 | `docker-gvisor`                                                                | `daytona`                                | `docker-cloud`                                    |
| Network `none`          | `--network none`                                                               | `networkBlockAll`                        | deny `**`                                         |
| Network `gateway`       | Only the gateway, to the allowed sites                                         | Daytona's `domainAllowList`              | Allow rules; needs the account to deny by default |
| Network `open`          | Refused                                                                        | Daytona's default                        | No policy: the account's applies                  |
| Gateway, key references | Yes                                                                            | No                                       | No                                                |
| Git                     | Through the gateway                                                            | Through Daytona's proxy (GitHub App)     | Through Docker's proxy (GitHub App)               |
| CPU and memory limits   | As set                                                                         | Rounded up to whole CPUs and GiB         | Smallest of five sizes that covers both           |
| Process limit           | Yes                                                                            | Not applied                              | Not applied                                       |
| "How many fit" sizing   | Yes, from the host                                                             | No host to size                          | No host to size                                   |
| Previews                | No                                                                             | Yes                                      | Yes                                               |
| Stops on its own        | No                                                                             | No (`autoStopInterval: 0`)               | Session ends after 24 hours                       |
| Cancelling a command    | Ends it                                                                        | Command ends when the sandbox is deleted | Kills its shell; started processes run on         |

- A sandbox with no gateway gets no provider keys, and a plan that
  needs `provider_api` waits with the reason `keys`.
- Git on Daytona and Docker Cloud Sandboxes
  (`SandboxAdapter.provider_git`): with a network, the run's sandbox
  is granted the tenant's GitHub App connection, never a personal
  token, and none when the tenant has more than one App connection.
  The worker keeps the App's installation token in the provider's own
  secret store (`packages/connections/src/sandbox/git-access.ts`):
  made before the sandbox, which mounts it as `GH_TOKEN`; its value
  replaced on each lease renewal; deleted with the sandbox and by the
  sweep's `remove`. The sandbox holds only a placeholder, which the
  provider's proxy swaps for the token on requests to GitHub.
  `github_git` gives
  `git clone "https://x-access-token:$GH_TOKEN@github.com/<owner>/<repo>.git"`.
  - Docker: a `github` service secret; Docker refuses a custom secret
    for github.com ("served by a managed integration"). Alpine's `git`
    may not trust Docker's proxy certificate, at
    `/etc/ssl/certs/credentials-proxy-ca.crt`; `github_git`'s note
    says so.
  - Daytona: an organization Secret allowed only for `github.com` and
    `api.github.com`. Managing Secrets needs an API key with
    `manage:secrets`. A new value takes up to 30 seconds to apply.
  - A secret whose sandbox is already gone is not swept; its token
    expires within the hour.
  - Tested 2026-11-28 with scripts against both providers: a private
    repository cloned with that URL, a new value reached a running
    sandbox (Docker about 2 seconds, Daytona about 30), and two Docker
    sandboxes' secrets stayed apart. A Werker run on Docker cloned the
    repository through `github_git`.
- With `open`, a plan's `web` need is met for any site. `open` is what
  Admin picks when a hosted provider is chosen: their sandboxes hold
  no keys and are not on the operator's network.
- `open` is refused for a Docker host, by the settings check and a
  table constraint: a container with an open network could reach that
  host's network. The adapter treats it as `none`.
- Every adapter names its sandbox `werker-run-<run id>`, labelled with
  the run and tenant, created on the run's first command. A restarted
  worker finds it by name and reuses it, starting it if stopped.
- Files come out through `Sandbox.read_file`
  ([files out](#files-out-of-the-sandbox)) and project files move in
  pieces through the sandbox's shell, so no adapter needs its own
  upload.

## What's built: Docker with gVisor

- **Adapter** `docker-gvisor`
  (`packages/connections/src/sandbox/docker-gvisor/adapter.ts`):
  drives the Docker CLI against the connection's base URL. The child
  process gets only `PATH`, `HOME`, `SSH_AUTH_SOCK` and `DOCKER_HOST`.
- **One sandbox per run:** a container run with `--runtime=runsc`,
  working directory `/work`.
- **Cleanup:** the sandbox is deleted (retried three times) before the
  run is marked finished, so a worker that dies during cleanup leaves
  the run to be resumed and cleaned up, not an orphan.
- **Settings** (Admin → Sandboxes, instance admins only; stored in
  `instance_settings`): the sandbox host (none means no sandboxes),
  the [images](#images) a sandbox can start from (default
  `node:22-alpine`), CPUs, memory and processes per sandbox (off
  unless set), most sandboxes at once, whether a waiting run's sandbox
  is stopped (default on), and network (`none` by default, or
  `gateway` with allowed sites). Workers check the host's CPUs and
  memory (`docker info`) when the host changes and every 10 minutes;
  Admin shows them and how many sandboxes fit (host memory less 10%,
  divided by memory per sandbox). `docker --cpus` is a ceiling, not a
  reservation, so memory is what limits how many fit.
- **`--pids-limit`** counts gVisor's own host threads as well as the
  sandbox's processes, so under runsc it bounds host threads. On a
  4-CPU host, 512 or lower fails to start; 1024 works.
- **Tool:** `shell@1`, for every tenant when the instance has a
  sandbox host. Tenants bringing their own sandbox host is not built.
  Code Mode scripts call `tools.shell({ command })` and get
  `{ stdout, stderr, exit_code }`. It is not replay-safe: a command
  cut off by a crash is reported as interrupted, not run again.
- **Over SSH** each Docker call opens a new connection (about 3 s). A
  worker on the sandbox host avoids the round trips.
- **Installing gVisor:** `scripts/install-gvisor.sh`. It reloads
  Docker rather than restarting it, so containers already running keep
  running.

## What's built: Daytona (hosted)

- **Adapter** `daytona`
  (`packages/connections/src/sandbox/daytona.ts`) through
  `@daytona/sdk` 2.1.0, using its `v0` client: the API at
  `https://app.daytona.io/api` that existing Daytona API keys work
  with. The SDK's README calls 2.x alpha.
- **Choosing it:** Admin → Sandboxes → "Sandboxes run on" → Daytona,
  then paste a Daytona API key. `instance_settings.sandbox_adapter`
  holds the choice; `sandbox_host` holds Daytona's API address when
  Daytona is on and stays what turns sandboxes on.
- **The key** is sealed by the web app to the install's public key
  (`instance_settings.sandbox_key`, context
  `werker-secret:instance:sandbox-key`). Only a worker can open it,
  and it is never shown again
  ([sealing](integrations.md#credentials-and-sandbox-access)). Saving
  a key or changing the adapter makes workers check again within 30
  seconds; the check lists sandboxes, so it passes only with a working
  key.
- **Never stops on its own**, so a long command is not cut off. The
  worker stops and deletes it and the [sweep](#sweep) removes
  leftovers. If every worker stays down, sandboxes keep running, and
  costing, until deleted in Daytona.
- **Commands:** Daytona returns one output stream, so each command
  runs inside a wrapper that reports its exit code, stdout and stderr
  separately. Command and wrapper are sent as base64. A stopped run
  stops waiting for its command; Daytona has no cancel.
- **Network:** `.example.com` is sent as `example.com` and
  `*.example.com`; with no sites `gateway` blocks everything.
  Daytona's
  [network limits](https://www.daytona.io/docs/en/network-limits/) say
  that on tiers 1 and 2 the organisation's own restrictions apply and
  a sandbox's setting cannot override them.
- **Image:** the wrapper needs `sh`, `base64`, `mktemp`, `head` and
  `tr`. The default `node:22-alpine` has them.
- **Not built:** choosing a region (the organisation's default is
  used), a self-hosted Daytona address, and Daytona's newer `v2` API.

## What's built: Docker Cloud Sandboxes (hosted)

- **Adapter** `docker-cloud`
  (`packages/connections/src/sandbox/docker-cloud/adapter.ts`): plain
  HTTPS calls to Docker's
  [Sandboxes API](https://docs.docker.com/reference/api/sandboxes/latest/)
  at `https://connect.docker.com/sandboxes`, with no SDK. Docker's
  sign-up page calls the platform experimental.
- **Choosing it:** Admin → Sandboxes → Docker Cloud Sandboxes, save,
  then enter a Docker ID and a personal access token made with "Allow
  Cloud Sandboxes access". The two are sealed together as
  `<Docker ID>:<token>` in `instance_settings.sandbox_key`.
- **A key belongs to one provider:** each provider's sealed key is
  kept in `sandbox_provider_keys`, so switching back to a provider
  needs no key typed again. `instance_settings.sandbox_key` is always
  the key of the provider chosen now, or null
  (`update_instance_settings` in the schema), so one provider's key is
  never sent to another. The app role cannot read
  `sandbox_provider_keys`. Remove key removes only the chosen
  provider's.
- **Signing in:** the worker exchanges the ID and token at
  `https://hub.docker.com/v2/auth/token` for an API token that lasts
  15 minutes, and renews it a minute before it ends. Each sandbox's
  own endpoint takes a second token that lasts 5 minutes, renewed the
  same way.
- **Names:** the display name is `werker-run-<run id>` (Docker refuses
  a second with the same name), with labels for the install, run and
  tenant.
- **Sizes:** Docker accepts five sizes only: 1 CPU with 2 GB, 2 with
  4, 4 with 8, 8 with 16 and 16 with 32. The CPU and memory limits
  pick the smallest that covers both; no limits means the smallest.
  Admin offers the five sizes instead of free numbers.
- **The 24-hour limit:** Docker ends a sandbox's session 24 hours
  after it starts; a longer timeout is refused. Sandboxes are created
  to stop then, not be deleted. A stopped sandbox keeps its files and
  memory, is not charged, and Docker starts it again on its next
  command. A single command still running at the 24-hour mark is not
  tested.
- **Commands** are started as a process and their output polled until
  they exit: after 0.1 s, then half as often each time, up to every 2
  s. One request held open for the whole command failed on a
  400-second command. Each command runs inside a wrapper that sends
  its output to files and prints them at the end: with a process left
  running in the background Docker otherwise reports
  `process output subscriber was disconnected` after 30 s.
- **Output:** at most 3 MB each of stdout and stderr per command, cut
  with a note on stderr.
- **Files** are checked in the sandbox (a regular file under `/work`,
  within the size limit), then read through Docker's files API as
  bytes.
- **Network:** `mode: denyAll` alone does not block anything: a new
  Docker account allows `**`, and deny rules are what beat it. So
  `none`, or `gateway` with no sites, denies `**`.
- **Allowed sites are not usable on a new account.** With the account
  allowing `**`, a sandbox that allowed only `example.com` still
  reached `registry.npmjs.org` and `1.1.1.1`. So with sites set the
  adapter reads the account's policy first and fails the command with
  the fix when it allows `**`: run `sbx --cloud policy init deny-all`
  for the account
  ([network policy](https://docs.docker.com/ai/sandboxes/cloud/network-policy/)).
  `.example.com` is sent as `example.com` and `**.example.com`.
- **Published ports:** `Sandbox.preview` publishes a port
  (`POST /v1/sandboxes/<id>/ports`) and returns Docker's address for
  it ([preview addresses](#preview-addresses)).
- **Account limits** (from Docker's
  [limits page](https://docs.docker.com/ai/sandboxes-api/limits/), not
  tested): 10 sandboxes running at once and 50 stored, stopped ones
  included.
- **Not built:** private images, choosing a region, Docker's volumes
  and snapshots, and Docker's local `sbx` sandboxes.

## Images

A sandbox starts from one image, which decides what is installed in
it. Each image is probed so that plans can pick one that has what the
work needs.

- **A list, with a default** (Admin → Sandboxes → Images; table
  `sandbox_images`): an instance admin lists image references. One is
  the default (`instance_settings.sandbox_image`): what a sandbox
  starts from when a plan picks none. Changes are saved at once. The
  default cannot be removed.
- **Probe** (`packages/runtime/src/sandbox/probe.ts`): a worker starts
  a sandbox from each listed image with no network, runs one read-only
  `sh` command in it and deletes it. Workers look for an image due a
  probe every 15 seconds. An image is due when it was never probed
  where sandboxes run now (the adapter and host), when Probe again was
  pressed, or when a provider key was saved. A rebuilt tag is not
  noticed: press Probe again. A probe does not count towards
  "Sandboxes at once". A hosted provider's images are not probed until
  its key is saved. The settings and key are read again for every
  image, so a change of provider or key needs no worker restart.
- **What a probe looks for** (`probe-script.ts`, fixed lists): the
  system from `/etc/os-release`; 11 languages with their version; 9
  package managers; 23 command-line tools; 16 Python modules by import
  name; global npm packages. A tool that is not on a list is not seen.
  The result is one line, for example
  `Alpine Linux v3.24. Languages: node 22.23.5. Package managers: npm, yarn, apk. Tools: wget, unzip, tar. Not installed: python3, git, curl.`
  "Not installed" names which of `python3`, `node`, `git` and `curl`
  are missing and, with Python, which of numpy, pandas and matplotlib.
  Nothing missing is named anywhere else in the line.
- **Changing provider** probes every image again there. Until an
  image's probe has finished it is not offered to plans.
- **A failed probe** is shown in Admin with its reason, and the image
  is not offered to plans.
- **Planning picks**: the generator's brief lists the default and
  every probed image with its line (`images_brief` in
  `packages/rules/src/sandbox-images.ts`). `define_workflow` takes
  `sandbox_image`; an image that is not listed is refused with the
  list, never started. The pick is kept in the plan
  (`PlanReport.sandbox_image`) on the run and on the agent or workflow
  the plan created. Naming the default, or none, is the default.
- **A run's image** (`run_sandbox_image` in `packages/db`): the run's
  own plan, else its saved workflow's or agent's plan, else its
  factory member's image, else the default. A pick that is no longer
  listed is replaced by the default and the run's log says so.
- **A run that plans its own work** has no pick until its generator
  has saved the plan, so its sandbox reads the image on its first use
  (`packages/runtime/src/sandbox/deferred.ts`). Every other run knows
  its image when it starts.
- **Agents are told**: each step's standing instructions end with the
  image and its probe line (`image_note`), and tell the agent to work
  with what is installed before reporting a tool as missing.
- **Factories**: the team generator is shown the same list and gives
  each member that has the shell a `sandbox_image`
  (`factory_members.sandbox_image`). Each turn of that member starts
  its sandbox from it. Team shows it as a badge beside the tools.
- **Probe sandboxes** are labelled with a tenant ID no tenant has. The
  [sweep](#sweep) leaves one while a probe is running and removes one
  a lost worker left behind.
- **A larger image starts more slowly.** On Docker Cloud Sandboxes the
  first command of a run on `continuumio/anaconda3:latest` took 67.9 s
  the first time the image was used and 7.2 s in the next run.

Not built: choosing an image by hand on an agent, workflow or member
(only planning picks one); an image per step (one run has one
sandbox); private images; building an image from a list of packages;
copying a member's image into a factory starter or a restored version
(both fall back to the default).

The image check is `pnpm eval:images`
([generation check](generation-check.md#sandbox-image-check)).

## Network and key references: the gateway

`instance_settings.sandbox_network` (`none`, `gateway` or `open`) is
set in Admin → Sandboxes; what each value does per provider is in the
[table above](#what-the-built-providers-support). The gateway is
Docker with gVisor only.

With `sandbox_network = gateway`:

- Sandboxes join `werker-sandboxes`, an internal Docker network with
  no route out. The only thing on it they can reach is
  `werker-gateway`, which is also on `werker-egress`.
- The gateway (`packages/connections/src/gateway-script.ts`, Node
  built-ins only, started with `node -e`, so nothing is installed on
  the host) is a forward proxy for hosts on `sandbox_allowed_hosts`
  (`.example.com` allows subdomains). Sandboxes get `HTTP_PROXY` and
  `HTTPS_PROXY` pointing at it, so `npm install` works when
  `registry.npmjs.org` is allowed, and `NODE_USE_ENV_PROXY=1` so
  Node's built-in `fetch` uses it too. Everything else is refused.
- **Key references:** when a run starts, the worker writes a grant to
  the gateway over the same SSH connection: the run's token and, per
  connection ID, its API origin and key (the run's chat connection and
  the tenant's bound connections). It sits in the gateway's
  memory-only `/run/grants`. The sandbox gets only `WERKER_RUN_ID`,
  `WERKER_RUN_TOKEN` and `WERKER_CONNECTIONS` (connection IDs). A
  request to `$WERKER_GATEWAY/v1/connections/<id>/<path>` with the
  `x-werker-run-id` and `x-werker-run-token` headers is sent to that
  connection's API with its key added. The grant is removed with the
  sandbox. The token is derived from the master key and run ID, so a
  restarted worker grants the token the sandbox already has.
- The gateway runs Werker's own program, never agent code, under
  Docker's default runtime (gVisor cannot use Docker's DNS on custom
  networks), read-only, as a non-root user, with no capabilities. For
  the same reason sandboxes get the gateway's address in their hosts
  file. It logs why it refuses a key request, never keys or tokens.
- Changing the allowlist replaces the gateway, which drops the grants
  of runs in progress.

## Preview addresses

For [seeing a project running](projects.md#seeing-a-project-running).
`SandboxAdapter.previews` says whether an adapter can give a sandbox's
port an address of the provider's own, and
`Sandbox.preview(port, seconds)` returns it
(`packages/connections/src/sandbox/types.ts`). Which adapters can is
in the [table above](#what-the-built-providers-support).

- **Docker Cloud Sandboxes** (`docker-cloud/ports.ts`): a published
  port, `https://<port>-<id>.sbx.sandboxes-cloud.docker.com`. Docker's
  [guide](https://docs.docker.com/ai/sandboxes-api/cookbook/expose-a-port-from-a-cloud-sandbox/)
  says the address is for HTTP, is not guarded by Docker's sign-in,
  and lasts until the sandbox is deleted. A port published twice gives
  the address it has.
- **Daytona:** the SDK's `getSignedPreviewUrl`. The token is in the
  address and expires. Written from the SDK's types; not run against
  Daytona.
- **Docker with gVisor:** none; `preview` throws. A container there
  has no network, or only the gateway's internal one. Giving a port an
  address would mean publishing it on the operator's Docker host (an
  address Werker does not know, with no certificate, on the host's own
  network), or passing the site through Werker's own address, where
  agent-written pages would share Werker's cookies. Neither is done;
  it needs a separate preview host name and a proxy on the operator's
  side ([live previews](#live-previews-planned)).

## Sweep

On start and every 10 minutes, a worker lists sandboxes on the
instance's sandbox host, Daytona account or Docker account and removes
those whose run is finished or gone, with their grants. A run waiting
for input (`needs_input`) keeps its sandbox: its files are the work so
far.

A [project preview](projects.md#seeing-a-project-running)'s sandbox is
labelled with the preview's ID where a run's has its run's. The sweep
keeps it while the preview is waiting, starting or running, and
removes it once the preview has ended (`sweep_sandboxes` in
`packages/runtime/src/sandbox/host.ts`).

## Files out of the sandbox

`Sandbox.read_file` reads a file a step listed in `finish_step`: a
script checks it is a regular file under `/work` after following
links, and not over the size limit, then prints it as base64. The path
is an argument to the script, never part of it.

## Live previews (planned)

**Not built.** Let a user open a dev server an agent is running inside
its sandbox, inspect the result, and ask the agent for changes without
deploying the generated app.

What is built instead is narrower:
[seeing a project running](projects.md#seeing-a-project-running)
starts a saved version of a project in a sandbox of its own, on a
hosted provider's address. It is not the run's sandbox, has no live
reload from an agent's edits, and does not work on Docker with gVisor.

The plan:

- An agent starts a dev server while working on an app. Werker offers
  a **Preview** action on the run, and changes can appear through the
  dev server's live reload.
- The connection would be: browser, then an authenticated preview
  gateway, then the run sandbox's dev server. Werker manages it; SSH
  forwarding is one possible transport, not something the user runs.
- A preview belongs to a run and its tenant, and opening it checks
  access to that run; an unguessable URL alone is not authorization.
- Generated apps are untrusted, so previews are served on a separate
  browser origin, without Werker session cookies or provider
  credentials.
- HTTP and WebSockets are forwarded, only to the registered dev-server
  endpoint of that sandbox, never to arbitrary worker, host or
  internal-network addresses.
- It needs an explicit lifetime that works with pause, completion and
  cleanup (the `needs_input` state keeps sandbox files, but waiting
  sandboxes can be stopped). A stopped or expired preview should say
  what happened rather than leave a broken link.

Open: how agents register a server and its readiness; how access is
authenticated on the separate origin; how routing works for local,
self-hosted and hosted installs; and when review ends.

## Not built

Other adapters (microsandbox, E2B, Docker's local `sbx`), installing
microsandbox, per-tenant allowlists, and recording gateway requests in
the audit log.

Limits on what the gateway lets through (found 2026-11-29, while
assessing a classifier shell gate,
[decision models](decision-models.md) phase 7):

- **Git history:** `git-receive-pack` is forwarded as it is
  (`forward_git` in `packages/connections/src/gateway-script.ts`), and
  the GitHub App can write contents, so a force push or a deleted
  branch or tag reaches GitHub. A rule here would refuse a ref update
  whose new value is all zeros (a deletion) or that changes a ref the
  run did not create. On Daytona and Docker Cloud Sandboxes the
  provider's proxy adds the token, so only the repository's own branch
  protection applies.
- **Service calls:** a request through a key reference is forwarded to
  the connection's API with any method. A read-only connection (only
  GET and HEAD) is not offered.

## Tested

Hosts checked 2026-11-08: a Hetzner cloud VM (4 CPU, aarch64, no KVM)
fits Docker with gVisor; a bare-metal PC (16 CPU, x86_64, KVM) fits
gVisor and microVMs. Neither had `runsc` installed; both ran Docker
with cgroup v2.

**Docker with gVisor**, on the cloud VM, 2026-11-09 (gVisor
release-20261102.0, Docker 27, Ubuntu 24.04, arm64):

| Check                         | Result                                          |
| ----------------------------- | ----------------------------------------------- |
| Kernel seen in the container  | `4.19.0-gvisor` (host `6.8.0`)                  |
| Start and stop, `alpine`      | about 330 ms (runc: about 370 ms)               |
| Node script, `node:22-alpine` | about 1 s including start                       |
| `--network none`              | outbound request blocked                        |
| Default network               | outbound request reached                        |
| `--memory 64m`                | process killed (exit 137) past the cap          |
| `--cpus 0.5`                  | CPU-bound script took 2.5 times as long         |
| Host files                    | `/etc/docker` not visible in the container      |
| `--pids-limit`                | 512 or lower: gVisor fails to start; 1024 works |

- Killing the worker as a run logged `done`: the next worker resumed
  it without repeating the command and deleted the sandbox.
- Over SSH from a remote worker, through one kept-open connection:
  create about 1.3 s, each command about 0.9 s.
- Gateway, with `registry.npmjs.org` allowed:
  `npm view left-pad version` worked, `https://example.com` was
  blocked, a request through a key reference got 200 from OpenAI's
  API, a wrong token got 403, and no key was in the sandbox's
  environment.

**Daytona**, 2026-11-23, through a worker with `pnpm eval:generation`
(model `gpt-5.6-luna`), image `node:22-alpine`, network `none`:

- Of 8 cases that needed a shell, 6 passed. `word-frequency-pipeline`
  failed because the image has no Python. `access-log-report` wrote
  its log but its step did not list the file to keep.
- Afterwards the account held no sandboxes.
- The images check passed 7 of 7 on 2026-11-26
  ([generation check](generation-check.md#sandbox-image-check)).
- Not run: the allowed-sites network, CPU and memory limits, stopping
  and restarting the sandbox of a run that waits for input, and
  network `open`.

**Docker Cloud Sandboxes**, 2026-11-24, the adapter driven by a script
on `node:22-alpine` with network `none`. It also ran through a worker
with the images check on 2026-11-26
([generation check](generation-check.md#sandbox-image-check)).

| Check                                            | Result                                                          |
| ------------------------------------------------ | --------------------------------------------------------------- |
| First command, which creates the sandbox         | 6.4 s                                                           |
| A later command                                  | about 0.5 s                                                     |
| Exit code, stdout and stderr                     | reported separately                                             |
| Network `none`                                   | `https://example.com` blocked                                   |
| A command that leaves a process running          | returned in 1 s                                                 |
| A 400-second command                             | completed (polled 177 times)                                    |
| Reading a 9 MB file                              | same SHA-256 as in the sandbox                                  |
| Reading a link out of `/work`, or a missing file | refused with the usual messages                                 |
| 5 MB of output                                   | cut at 3 MB, with a note on stderr                              |
| Stopping a command                               | rejected in 2 s; a `sleep` it had started kept running          |
| Stop, then a command from a new worker           | 46 s (Docker took about 35 s to stop); files and processes kept |
| Delete                                           | sandbox gone, none left on the account                          |

- Previews, 2026-11-27: a Node server on port 8080 answered at its
  address with 200, and the address returned 404 after the sandbox was
  deleted.
- Sweep, 2026-11-27: a worker restarted while a preview ran left its
  sandbox, and a sandbox whose preview row was marked ended was
  removed. A sandbox planted with a finished run's label was removed
  in an earlier test.
- Images, 2026-11-26: Docker Cloud to Daytona and back, all three
  images probed on each within a minute, the same worker process
  throughout. `continuumio/anaconda3:latest` took 60 s to probe on
  Daytona; `jupyter/scipy-notebook:latest` failed to probe on Docker
  Cloud Sandboxes because it runs as a user that cannot create
  `/work`.
- Not run: allowed sites with the account denying by default, and
  network `open` with either hosted provider.
