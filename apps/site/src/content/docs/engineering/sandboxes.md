---
title: How sandboxes work
description:
  'Where agent code runs: the four sandbox adapters, and one sandbox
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

Werker runs code on the operator's Docker host with gVisor or on a
hosted provider. See
[choosing a provider](../sandboxes.md#choosing-a-provider).

## A sandbox is a connection

A sandbox provider is a [connection](capabilities.md) with an adapter,
like an AI provider. The operator chooses which adapters a server
uses: hosted (Daytona, E2B, Docker Cloud Sandboxes) or local on the
server (gVisor).

## Every run gets its own sandbox

Each run executes in its own sandbox, created for the run and deleted
after it. Nothing a run generates executes in the worker process.
