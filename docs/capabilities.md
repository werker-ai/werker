---
title: Connections, capabilities and tools
aliases: [providers, adapters, tool registry]
---

# Connections, capabilities and tools

How Werker reaches external services without hard-coding providers.
This is an early design and will change as code is built on it.

## Layers

- **Connection** (`Connection` in `@werkerai/domain`): an adapter
  name, an optional base URL and a reference to a stored secret. The
  operator creates connections; the set of adapters is open.
- **Capability** (`CapabilityRef`): a contract Werker owns, identified
  by name and version, such as a classifier or a reasoning call. A
  provider's own request format does not leak into it.
- **Implementation** (`CapabilityImplementation` in
  `@werkerai/connections`): code that serves one capability version
  through one adapter.
- **Binding** (`CapabilityBinding`): the operator's choice of
  connection for a capability.
- **Tool** (`Tool`, `create_tool_registry`): what programs call. Bound
  capabilities, sandbox tools and MCP tools share one registry.

`bind_capabilities` turns bindings into tools: it finds the
connection, picks the implementation for that adapter and version, and
resolves the secret through a caller-supplied function.

## Why

- Self-hosters add connections instead of setting one environment
  variable per provider.
- A classifier, model or other service can be swapped without changing
  programs that call it.
- Code Mode programs and saved equipment depend only on tool names and
  versions. `ToolRegistry.unmet` (backed by `unmet_capabilities` in
  `@werkerai/rules`) reports what a saved program needs that the
  current configuration does not provide.

## Not built yet

Capability argument and result shapes, binding the capability registry
into runs, and an operator UI. Connections and their encrypted keys
are stored in Postgres (see
[the spike notes](spike-first-run.md#stored-secrets)).
