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
uses. Runs that only call tools through Code Mode (QuickJS/WASM) do
not need a sandbox.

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

## Not built

The sandbox adapter interface (launch, inspect, cancel, outputs,
cleanup), any adapter, and installing gVisor or microsandbox.
