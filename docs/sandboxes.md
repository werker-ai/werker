---
title: Sandboxes
aliases:
  [sandbox adapters, gvisor, microvm, firecracker, microsandbox]
---

# Sandboxes

Where agent code runs. Planned design; no sandbox adapter is built
yet.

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
  `--runtime=runsc`, `--network none`, working directory `/work`,
  created on the run's first command. A restarted worker finds it by
  name and reuses it.
- **Cleanup:** the sandbox is deleted before the run is marked
  finished, so a worker that dies during cleanup leaves the run to be
  resumed and cleaned up, not an orphan. Tested by killing the worker
  as a run logged `done`: the next worker resumed it without repeating
  the command and deleted the sandbox.
- **Settings** (`instance_settings`, `pnpm db:settings`):
  `sandbox_image` (default `node:22-alpine`), `sandbox_memory_mb`,
  `sandbox_cpus`, `sandbox_pids_limit`; limits are off unless set.
- **Tool:** `shell@1`, bound per tenant like any capability:
  `pnpm connect --tenant <slug> --adapter docker-gvisor --key-env none --base-url ssh://<host> --bind shell@1`.
  Code Mode scripts call `tools.shell({ command })` and get
  `{ stdout, stderr, exit_code }`. It is not replay-safe: a command
  cut off by a crash is reported as interrupted, not run again.
- **Timing over SSH** from a remote worker: about 3 s per Docker call
  (a new SSH connection each time); through one kept-open connection,
  create about 1.3 s, each command about 0.9 s. A worker on the
  sandbox host avoids the network round trips.

Known gaps: no network in sandboxes yet (so no package installs); a
sandbox whose deletion fails (host unreachable) is logged, not
retried; no sweep for sandboxes left by other causes.

## Not built

The secret-reference proxy, network access for sandboxes, other
adapters (microsandbox, hosted), and installing microsandbox.
