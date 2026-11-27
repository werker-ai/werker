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
The rest is planned design.

## Why sandbox

Code that agents write and run is treated as untrusted, even when the
agent that built them meant no harm. Text an agent reads can steer it
(prompt injection), generated code can be wrong, and packages it
installs can be malicious. A sandbox limits what any of these can
reach.

## A sandbox is a connection

A sandbox provider is a [connection](capabilities.md) with an adapter,
like an AI provider. The operator chooses which adapters a server
uses: hosted (Daytona, Docker Cloud Sandboxes, E2B) or local on the
server (gVisor, microsandbox).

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
  tenant and capability.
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
  so they do not run on the cloud VM either. Only Docker's hosted
  Cloud Sandboxes are built.

## Checking a host

Read-only:

```sh
uname -m                 # architecture
systemd-detect-virt      # "none" on bare metal
ls -l /dev/kvm           # present: microVMs possible
docker info --format '{{range $k, $v := .Runtimes}}{{$k}} {{end}}'
command -v runsc         # gVisor installed
```

## Test hosts

Checked 2026-11-08:

| Host                    | Arch    | KVM | Fits               |
| ----------------------- | ------- | --- | ------------------ |
| Hetzner cloud VM, 4 CPU | aarch64 | No  | Docker with gVisor |
| Bare-metal PC, 16 CPU   | x86_64  | Yes | gVisor, microVMs   |

Neither had `runsc` installed; both run Docker with cgroup v2.

## gVisor on the cloud VM

Installed 2026-11-09 with `scripts/install-gvisor.sh` (gVisor
release-20261102.0, Docker 27, Ubuntu 24.04, arm64). Docker was
reloaded, not restarted, and the containers already on the host kept
running.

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

`--pids-limit` counts gVisor's own host threads as well as the
sandbox's processes, so under runsc it bounds host threads and needs a
value of at least 1024 on this 4-CPU host.

## What's built: Docker with gVisor

- **Adapter** `docker-gvisor`
  (`packages/connections/src/sandbox/docker-gvisor/adapter.ts`):
  drives the Docker CLI against the connection's base URL
  (`ssh://user@host`, or a forwarded `unix://` socket). The child
  process gets only `PATH`, `HOME`, `SSH_AUTH_SOCK` and `DOCKER_HOST`.
- **One sandbox per run:** a container named `werker-run-<run id>`,
  `--runtime=runsc`, working directory `/work`, created on the run's
  first command. A restarted worker finds it by name and reuses it.
- **Cleanup:** the sandbox is deleted (retried three times) before the
  run is marked finished, so a worker that dies during cleanup leaves
  the run to be resumed and cleaned up, not an orphan. Tested by
  killing the worker as a run logged `done`: the next worker resumed
  it without repeating the command and deleted the sandbox.
- **Settings** (Admin → Sandboxes, instance admins only; stored in
  `instance_settings`): the sandbox host (`ssh://user@host`; none
  means no sandboxes), the [images](#images) a sandbox can start from
  (default `node:22-alpine`), CPUs, memory and processes per sandbox
  (off unless set), most sandboxes at once, whether a waiting run's
  sandbox is stopped (default on), and network (`none` by default, or
  `gateway` with allowed sites). Workers check the host's CPUs and
  memory (`docker info`) when the host changes and every 10 minutes;
  Admin shows them and how many sandboxes fit (host memory less 10%,
  divided by memory per sandbox). `docker --cpus` is a ceiling, not a
  reservation, so memory is what limits how many fit.
- **Tool:** `shell@1`, for every tenant when the instance has a
  sandbox host. Tenants bringing their own sandbox host is not built.
  Code Mode scripts call `tools.shell({ command })` and get
  `{ stdout, stderr, exit_code }`. It is not replay-safe: a command
  cut off by a crash is reported as interrupted, not run again.
- **Timing over SSH** from a remote worker: about 3 s per Docker call
  (a new SSH connection each time); through one kept-open connection,
  create about 1.3 s, each command about 0.9 s. A worker on the
  sandbox host avoids the network round trips.

## What's built: Daytona (hosted)

Added 2026-11-23 and run on Daytona the same day with
`pnpm eval:generation` (results file
`generation-2026-11-23T19-25-24-672Z.json`, model `gpt-5.6-luna`),
image `node:22-alpine`, network `none`, several runs at once:

- 8 cases needed a shell. 6 passed: `poem-word-count`,
  `team-salaries`, `tested-function`, `prime-squares-chart`,
  `sales-bar-chart` and `cli-three-files`.
- `word-frequency-pipeline` failed because the image has no Python.
- `access-log-report` wrote its log in the sandbox but its step did
  not list the file to keep. No file read failed.
- Afterwards the Daytona account held no sandboxes: every one was
  deleted.
- An earlier run that day had two cases interrupted. The worker was
  running under `node --watch` while its source files were being
  saved, which restarts it; both cases passed in this run.

Not run on Daytona yet: the allowed-sites network (every case that
needs `web` was skipped), CPU and memory limits, and stopping and
restarting the sandbox of a run that waits for input.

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
  and it is never shown again. Saving a key or changing the adapter
  makes workers check again within 30 seconds; the check lists
  sandboxes, so it passes only with a working key.
- **One sandbox per run**, named `werker-run-<run id>` and labelled
  with the run and tenant, created from the image setting on the run's
  first command. A restarted worker finds it by name and starts it if
  it was stopped.
- **It never stops on its own** (`autoStopInterval: 0`), so a long
  command is not cut off. The worker stops and deletes it and the
  sweep removes leftovers. If every worker stays down, sandboxes keep
  running, and costing, until deleted in Daytona.
- **Commands:** Daytona returns one output stream, so each command
  runs inside a wrapper that reports its exit code, stdout and stderr
  separately. Command and wrapper are sent as base64. A stopped run
  stops waiting for its command; Daytona has no cancel, so the command
  itself ends when the sandbox is deleted.
- **Limits:** CPUs and memory round up to whole CPUs and whole GiB
  (Daytona's units). The process limit is not applied. Empty limits
  leave Daytona's defaults.
- **Network:** `none` is Daytona's `networkBlockAll`. `gateway` with
  allowed sites becomes Daytona's `domainAllowList` (`.example.com` is
  sent as `example.com` and `*.example.com`); with no sites it blocks
  everything. Daytona's
  [network limits](https://www.daytona.io/docs/en/network-limits/) say
  that on tiers 1 and 2 the organisation's own restrictions apply and
  a sandbox's setting cannot override them.
- **No gateway, so no key references:** a Daytona sandbox cannot reach
  the gateway. It gets no provider keys and no Git through the
  gateway, `github_git` is not offered, and a plan that needs
  `provider_api` or Git waits with the reason `keys`.
- **Not built for Daytona:** choosing a region (the organisation's
  default is used), a self-hosted Daytona address, Daytona's newer
  `v2` API, and sizing "how many fit" (Daytona has no host to size).
- **Image:** the wrapper needs `sh`, `base64`, `mktemp`, `head` and
  `tr`. The default `node:22-alpine` has them.

## What's built: Docker Cloud Sandboxes (hosted)

Added 2026-11-24 and run against Docker the same day: the adapter
itself, driven by a script, on image `node:22-alpine` with network
`none`. Not yet run through a worker or `pnpm eval:generation`.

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
- **A key belongs to one provider** (changed 2026-11-26): each
  provider's sealed key is kept in `sandbox_provider_keys`, so
  switching back to a provider needs no key typed again.
  `instance_settings.sandbox_key` is always the key of the provider
  chosen now, or null (`update_instance_settings` in the schema), so
  one provider's key is never sent to another. The app role cannot
  read `sandbox_provider_keys`. Remove key removes only the chosen
  provider's. Before this, changing the provider deleted the key.
- **Signing in:** the worker exchanges the ID and token at
  `https://hub.docker.com/v2/auth/token` for an API token that lasts
  15 minutes, and renews it a minute before it ends. Each sandbox's
  own endpoint takes a second token that lasts 5 minutes, renewed the
  same way.
- **One sandbox per run**, with display name `werker-run-<run id>`
  (Docker refuses a second with the same name) and labels for the
  install, run and tenant. A restarted worker finds it by that name.
- **Sizes:** Docker accepts five sizes only: 1 CPU with 2 GB, 2 with
  4, 4 with 8, 8 with 16 and 16 with 32. The CPU and memory limits
  pick the smallest that covers both; no limits means the smallest.
  The process limit is not applied. Admin offers the five sizes
  instead of free numbers.
- **The 24-hour limit:** Docker ends a sandbox's session 24 hours
  after it starts; a longer timeout is refused. Sandboxes are created
  to stop then, not be deleted. A stopped sandbox keeps its files and
  memory, is not charged, and Docker starts it again on its next
  command (2 s). A single command still running at the 24-hour mark is
  not tested.
- **Commands** are started as a process and their output polled until
  they exit: after 0.1 s, then half as often each time, up to every 2
  s. One request held open for the whole command failed on a
  400-second command. Each command runs inside a wrapper that sends
  its output to files and prints them at the end: with a process left
  running in the background Docker otherwise reports
  `process output subscriber was disconnected` after 30 s.
- **Output:** at most 3 MB each of stdout and stderr per command.
  Docker marked 12 MB of output incomplete.
- **Stopping a command** kills its shell. A process that the command
  started keeps running until the sandbox is deleted.
- **Files** are checked in the sandbox (a regular file under `/work`,
  within the size limit), then read through Docker's files API as
  bytes.
- **Network:** `none`, or `gateway` with no sites, denies `**`, which
  blocked every request tried. `mode: denyAll` alone did not: a new
  Docker account allows `**`, and deny rules are what beat it.
- **Allowed sites are not usable on a new account.** With the account
  allowing `**`, a sandbox that allowed only `example.com` still
  reached `registry.npmjs.org` and `1.1.1.1`. So with sites set the
  adapter reads the account's policy first and fails the command with
  the fix when it allows `**`: run `sbx --cloud policy init deny-all`
  for the account
  ([network policy](https://docs.docker.com/ai/sandboxes/cloud/network-policy/)).
  Not run with the account denying by default. `.example.com` is sent
  as `example.com` and `**.example.com`; as deny rules those matched a
  site and its subdomains.
- **No gateway, so no key references:** as on Daytona, sandboxes get
  no provider keys and no Git, and a plan that needs them waits with
  the reason `keys`.
- **Published ports** (added 2026-11-27): `Sandbox.preview` publishes
  a port (`POST /v1/sandboxes/<id>/ports`) and returns Docker's
  address for it ([preview addresses](#preview-addresses)).
- **Not built for Docker cloud:** private images, choosing a region,
  Docker's volumes and snapshots, and Docker's local `sbx` sandboxes.
- **Account limits** (from Docker's
  [limits page](https://docs.docker.com/ai/sandboxes-api/limits/), not
  tested): 10 sandboxes running at once and 50 stored, stopped ones
  included.

## Images

Added 2026-11-26. A sandbox starts from one image, which decides what
is installed in it. Before this, every sandbox started from the one
image in Admin → Sandboxes and nothing said what that image had: a
plan that needed Python ran on `node:22-alpine` and its step failed,
or fell back to Node when the agent thought to.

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
  image, so a change of provider or key needs no worker restart
  (tested 2026-11-26: Docker cloud to Daytona and back, all three
  images probed on each within a minute, the same worker process
  throughout).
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
  image's probe has finished it is not offered to plans, so work
  planned in that minute picks from the images already probed
  (`continuumio/anaconda3:latest` took 60 s to probe on Daytona).
- **A failed probe** is shown in Admin with its reason, and the image
  is not offered to plans. `jupyter/scipy-notebook:latest` failed on
  Docker cloud: it runs as a user that cannot create `/work`.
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
- **A larger image starts more slowly.** On Docker cloud the first
  command of a run on `continuumio/anaconda3:latest` took 67.9 s the
  first time the image was used and 7.2 s in the next run; on
  `node:22-alpine` it was measured at 6.4 s (above).
- **Checked** with `pnpm eval:images`
  ([generation check](generation-check.md#sandbox-image-check)).

Not built: choosing an image by hand on an agent, workflow or member
(only planning picks one); an image per step (one run has one
sandbox); private images; building an image from a list of packages;
copying a member's image into a factory starter or a restored version
(both fall back to the default).

## Network settings

`instance_settings.sandbox_network`, set in Admin → Sandboxes:

| Setting   | Docker with gVisor                     | Daytona                     | Docker cloud                                      |
| --------- | -------------------------------------- | --------------------------- | ------------------------------------------------- |
| `none`    | `--network none`                       | `networkBlockAll`           | deny `**`                                         |
| `gateway` | only the gateway, to the allowed sites | Daytona's `domainAllowList` | allow rules; needs the account to deny by default |
| `open`    | refused                                | Daytona's own default       | no policy: the account's applies                  |

- `open` (added 2026-11-24) is what Admin picks when a hosted provider
  is chosen: both providers allow every site by default, and their
  sandboxes hold no keys and are not on the operator's network.
- `open` is refused for a Docker host, by the settings check and a
  table constraint: a container with an open network could reach that
  host's network. The adapter treats it as `none`.
- With `open`, a plan's `web` need is met for any site; `provider_api`
  and Git still wait with the reason `keys`.
- Not run against either provider with `open` yet.

## Network and key references: the gateway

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

Tested on the cloud VM with `registry.npmjs.org` allowed:
`npm view left-pad version` worked, `https://example.com` was blocked,
a request through a key reference got 200 from OpenAI's API, a wrong
token got 403, and no key was in the sandbox's environment.

## Preview addresses

Added 2026-11-27, for
[seeing a project running](projects.md#seeing-a-project-running).
`SandboxAdapter.previews` says whether an adapter can give a sandbox's
port an address of the provider's own, and
`Sandbox.preview(port, seconds)` returns it
(`packages/connections/src/sandbox/types.ts`).

| Adapter            | `previews` | The address                                                              |
| ------------------ | ---------- | ------------------------------------------------------------------------ |
| Docker cloud       | yes        | A published port: `https://<port>-<id>.sbx.sandboxes-cloud.docker.com`   |
| Daytona            | yes        | The SDK's `getSignedPreviewUrl`: the token is in the address and expires |
| Docker with gVisor | no         | None. `preview` throws                                                   |

- **Docker cloud** (`docker-cloud/ports.ts`): Docker's
  [guide](https://docs.docker.com/ai/sandboxes-api/cookbook/expose-a-port-from-a-cloud-sandbox/)
  says the address is for HTTP, is not guarded by Docker's sign-in,
  and lasts until the sandbox is deleted. A port published twice gives
  the address it has. Run against Docker: a Node server on port 8080
  answered at the address 200, and the address returned 404 after the
  sandbox was deleted.
- **Daytona:** written from the installed SDK's types (`@daytona/sdk`
  2.1.0, `Sandbox.getSignedPreviewUrl`). Not run against Daytona.
- **Docker with gVisor: not available.** A container there has no
  network, or only the gateway's internal one. Giving a port an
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
far. Tested by planting a sandbox labelled with a finished run.

A [project preview](projects.md#seeing-a-project-running)'s sandbox is
labelled with the preview's ID where a run's has its run's. The sweep
keeps it while the preview is waiting, starting or running, and
removes it once the preview has ended (`sweep_sandboxes` in
`packages/runtime/src/sandbox/host.ts`). Tested 2026-11-27 on Docker
cloud: a worker restarted while a preview ran left its sandbox, and a
sandbox whose preview row was marked ended was removed.

## Files out of the sandbox

`Sandbox.read_file` reads a file a step listed in `finish_step`: a
script checks it is a regular file under `/work` after following
links, and not over the size limit, then prints it as base64. The path
is an argument to the script, never part of it.

## Live previews (planned)

**Not built.** Let a user open a dev server an agent is running inside
its sandbox, inspect the result, and ask the agent for changes without
deploying the generated app.

What is built instead (2026-11-27) is narrower:
[seeing a project running](projects.md#seeing-a-project-running)
starts a saved version of a project in a sandbox of its own, on a
hosted provider's address. It is not the run's sandbox, has no live
reload from an agent's edits, and does not work on Docker with gVisor.

### User experience

An agent starts a dev server while working on an app. Werker offers a
**Preview** action on the run. The user opens it, tries the app, and
feeds changes back into the same run. Changes can appear through the
dev server's live reload rather than requiring another deployment.

The intended connection is:

**Browser → authenticated preview gateway → run sandbox's dev server**

Werker would manage the connection. SSH forwarding is one possible
transport when the sandbox host is remote, not a requirement for the
user to run SSH themselves. Avoid per-preview DNS setup or exposing a
dev-server port directly to the internet.

### Access and isolation

- A preview belongs to a run and its tenant. Opening it must check
  access to that run; an unguessable URL alone is not authorization.
- Generated apps are untrusted. Serve previews on a separate browser
  origin, without Werker session cookies or provider credentials.
- Forward HTTP and WebSockets so interactive apps and hot reload work.
- Forward only the registered dev-server endpoint for that sandbox,
  not arbitrary worker, host or internal-network addresses.
- This is browser access into a sandbox, distinct from the existing
  gateway's outbound networking and credential injection.

### Lifetime

Keep the dev server and sandbox available while the user reviews the
result. The existing `needs_input` state retains sandbox files, but
waiting sandboxes can be stopped; finished runs are cleaned up.
Preview review therefore needs an explicit lifetime that works with
pause, completion and cleanup. A stopped or expired preview should
explain what happened rather than leave a broken link.

### Decisions still open

How agents register a server and its readiness; how preview access is
authenticated on its separate origin; how routing works for local,
self-hosted and hosted installations; and when review ends so its
resources can be released. SSH is an option, not a selected deployment
architecture.

The feature should be verified with a real sandbox dev server: opening
it from a run, live reload after an agent's edit, access denial for
another tenant, and cleanup when review ends.

## Not built

Other adapters (microsandbox, E2B, Docker's local `sbx`), installing
microsandbox, per-tenant allowlists, and recording gateway requests in
the audit log.
