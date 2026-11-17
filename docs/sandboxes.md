---
title: Sandboxes
aliases:
  [sandbox adapters, gvisor, microvm, firecracker, microsandbox]
---

# Sandboxes

Where agent code runs. The Docker with gVisor adapter is built (see
[what's built](#whats-built-docker-with-gvisor)); the rest is planned
design.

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

## Network and key references: the gateway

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

On start and every 10 minutes, a worker lists sandboxes on every
sandbox host (`sandbox_hosts()`, the one cross-tenant read: host URLs
only) and removes those whose run is finished or gone, with their
grants. A run waiting for input (`needs_input`) keeps its sandbox: its
files are the work so far. Tested by planting a sandbox labelled with
a finished run.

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

Other adapters (microsandbox, hosted), installing microsandbox,
per-tenant allowlists, and recording gateway requests in the audit
log.
