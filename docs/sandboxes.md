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
  ]
---

# Sandboxes

Where agent code runs. Two adapters are built:
[Docker with gVisor](#whats-built-docker-with-gvisor) on the
operator's own host, and [Daytona](#whats-built-daytona-hosted), which
hosts the sandboxes. The rest is planned design.

## Why sandbox

Code that agents write and run is treated as untrusted, even when the
agent that built them meant no harm. Text an agent reads can steer it
(prompt injection), generated code can be wrong, and packages it
installs can be malicious. A sandbox limits what any of these can
reach.

## A sandbox is a connection

A sandbox provider is a [connection](capabilities.md) with an adapter,
like an AI provider. The operator chooses which adapters a server
uses: hosted (Daytona, E2B) or local on the server (gVisor,
microsandbox).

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
| Hosted (Daytona, E2B)                                  | Provider's                            | Account and usage charges                  |

- gVisor is stronger than plain containers but weaker than a separate
  kernel, and slows syscall-heavy work.
- Firecracker is a primitive: using it directly means building what
  microsandbox and E2B already provide.
- Most VPS plans do not expose `/dev/kvm`, so gVisor is the option
  that works on them. Bare-metal and dedicated servers, and clouds
  with nested virtualisation, can run microVMs.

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

- **Adapter** `docker-gvisor` (`packages/connections/src/sandbox.ts`):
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
  means no sandboxes), image (default `node:22-alpine`), CPUs, memory
  and processes per sandbox (off unless set), most sandboxes at once,
  whether a waiting run's sandbox is stopped (default on), and network
  (`none` by default, or `gateway` with allowed sites). Workers check
  the host's CPUs and memory (`docker info`) when the host changes and
  every 10 minutes; Admin shows them and how many sandboxes fit (host
  memory less 10%, divided by memory per sandbox). `docker --cpus` is
  a ceiling, not a reservation, so memory is what limits how many fit.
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
`generation-2026-11-23T18-56-17-746Z.json`, model `gpt-5.6-luna`),
image `node:22-alpine`, network `none`:

- 8 cases needed a shell. 5 passed: `poem-word-count`,
  `tested-function`, `prime-squares-chart`, `sales-bar-chart` and
  `access-log-report`.
- 11 files were copied out of sandboxes across 7 runs.
- Afterwards the Daytona account held no sandboxes: every one was
  deleted.
- `word-frequency-pipeline` failed because the image has no `python3`.
- `team-salaries` failed ("the shell tool was interrupted twice") and
  `cli-three-files` finished but kept no files. Both runs were claimed
  again mid-step. The worker was running under `node --watch` and its
  source files were saved between 18:57:41 and 18:58:48, which
  restarts it. That is the likely cause; the adapter was not shown to
  be at fault, and it was not ruled out.

Not run on Daytona yet: the allowed-sites network (every case that
needs `web` was skipped), CPU and memory limits, and stopping and
restarting the sandbox of a run that waits for input.

- **Adapter** `daytona`
  (`packages/connections/src/sandbox-daytona.ts`) through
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

## Sweep

On start and every 10 minutes, a worker lists sandboxes on the
instance's sandbox host or Daytona account and removes those whose run
is finished or gone, with their grants. A run waiting for input
(`needs_input`) keeps its sandbox: its files are the work so far.
Tested by planting a sandbox labelled with a finished run.

## Files out of the sandbox

`Sandbox.read_file` reads a file a step listed in `finish_step`: a
script checks it is a regular file under `/work` after following
links, and not over the size limit, then prints it as base64. The path
is an argument to the script, never part of it.

## Live previews (planned)

**Not built.** Let a user open a dev server an agent is running inside
its sandbox, inspect the result, and ask the agent for changes without
deploying the generated app.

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

Other adapters (microsandbox, E2B), installing microsandbox,
per-tenant allowlists, and recording gateway requests in the audit
log.
