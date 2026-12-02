---
title: How sandboxes work
description:
  'Where agent code runs: the three sandbox adapters, and one sandbox
  per run.'
updated: 2026-12-02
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

# How sandboxes work

Where agent code runs. Three adapters are built:
[Docker with gVisor](#whats-built-docker-with-gvisor) on the
operator's own host, and two that host the sandboxes:
[Daytona](#whats-built-daytona-hosted) and
[Docker Cloud Sandboxes](#whats-built-docker-cloud-sandboxes-hosted).
Other adapters are not built
([#21](https://github.com/werker-ai/werker/issues/21)).

## A sandbox is a connection

A sandbox provider is a [connection](capabilities.md) with an adapter,
like an AI provider. The operator chooses which adapters a server
uses: hosted (Daytona, Docker Cloud Sandboxes) or local on the server
(gVisor).

## Every run gets its own sandbox

Each run executes in its own sandbox, created for the run and deleted
after it. Nothing a run generates executes in the worker process.
