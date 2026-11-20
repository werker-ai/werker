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

## What's built

- **Provider setup:** Admin → Connections → Connect stores a provider
  API key encrypted so only the worker's master key opens it. No
  per-provider environment variable is needed. OpenAI, Anthropic,
  Google Gemini, OpenRouter, Mistral, Groq, xAI, Fireworks and
  TypeSafe are supported; only OpenAI and Fireworks have been used
  with a real key and report which models a key can use. The first
  OpenAI or TypeSafe connection is bound to `classify@1`
  automatically; other bindings still use the operator CLI.
- **classify@1:** label a JSON `state` against `questions` (choice,
  score or bool) and get `{ answers }`. Implemented through pi-ai's
  classifier API for the `typesafe` (Jev) and `openai` adapters
  (`packages/connections/src/classify.ts`).
- **Bindings:** `capability_bindings` (under RLS) records which
  connection and model serve a capability for a tenant.
  `pnpm connect --adapter typesafe --key-env TYPESAFE_API_KEY --bind classify@1 --model jev-latest`
  adds the connection and binds it; the model is checked against the
  adapter's classifier catalogue.
- **In runs:** the worker turns the tenant's bindings into tools that
  Code Mode scripts call as `tools.classify(...)`, each with its own
  connection's key. They are not offered to the model directly, and
  Code Mode's own `models.*` is off, so scripts never name a provider.
  These calls run in the worker, scoped to the run's tenant (see
  [sandboxes](sandboxes.md#every-run-gets-its-own-sandbox)).
- **shell@1:** runs a command in the run's own sandbox (see
  [sandboxes](sandboxes.md#whats-built-docker-with-gvisor)); every
  tenant has it when the instance has a sandbox host (Admin →
  Sandboxes).
- **Chat model:** a run uses the tenant's oldest connection that
  offers its model.
- **Model check:** workers ask each `openai` and `fireworks`
  connection's `GET /models` which models its key can use, on
  start-up, hourly, when a connection is added, and from Admin →
  Models → Check now (`packages/runtime/src/model-check.ts`). Results
  are in `connection_models`. A catalogue model the provider does not
  list is not offered; before the first check, every catalogue model
  is. Fireworks does not list its `*-latest` router models, so they
  are not offered.
- **Allowed models:** an admin can limit a tenant to chosen models in
  Admin → Models (`tenant_models`; no rows allows every available
  model). The model menu and `queue_run` only accept models that are
  available and allowed.

## Factory member tools

Each factory member has an `allowed_tools` list of unversioned tool
names, such as `shell` and `classify`. A new member's list comes from
its role preset (`/factories/presets`): by default none for a lead and
every available tool for a specialist. Omitted or empty means no
capability or sandbox tools, not all tools. The worker intersects that
list with the tenant's bound, implemented capabilities and the
instance's available sandbox; a preference cannot grant an unavailable
tool. It applies to every turn a member takes in a room, including
follow-ups and retries. Standalone agent and workflow runs retain
their existing availability. Workflow control tools such as
`finish_step`, `ask_members` and `open_room` are not capability tools
and are not governed by this list. Factory members are launched
through factory threads, not as standalone agents or workflow steps,
so those preferences cannot be bypassed. A member's configuration
cannot be changed while its team has a turn queued, running or
waiting. The preference is read when a turn starts; a later policy
change does not revoke tools from a turn already running.

## Service connections

**Admin → Connections** manages model keys, GitHub tokens, HTTP APIs
and remote MCP servers: named connections, checks, credential
replacement and disconnection. Service tools are available to runs
without a capability-binding setup step; factory members still need
the corresponding allowed tool names. See
[connection and integration onboarding](integrations.md) for the
flows, runtime tools, Git gateway and limitations.

The registry of implemented model providers is still explicit. A
custom endpoint changes where that adapter connects; it does not add
an arbitrary new provider or model catalog.

## Not built yet

Other capabilities, operator UI for capability bindings, and recording
capability calls in the audit log. GitHub App/OAuth installation, a
hosted app catalog and automatic notification routing are also not
implemented; generic API/MCP access is not a substitute for claiming
those flows exist.
