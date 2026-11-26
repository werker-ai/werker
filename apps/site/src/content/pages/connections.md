---
title: Connections and tools
description:
  Which model providers and outside services Werker can connect, how
  credentials are stored, what tools agents get, and what is verified.
updated: 2026-11-26
---

Werker uses your own keys: you add a model provider key, a GitHub
token, an HTTP API key or a remote MCP server in the admin screen, per
tenant (one organisation's isolated space in an install). Connections
are direct keys or tokens only. There is no OAuth sign-in flow and no
hosted app catalogue. Most connections have been checked only with
synthetic tests, not live accounts.

## Model providers

Admin → Connections takes a key for any of these nine providers:
OpenAI, Anthropic, Google Gemini, OpenRouter, Mistral, Groq, xAI,
Fireworks and TypeSafe. All nine have adapters, but only OpenAI and
Fireworks have been used with a real key. Those two also report which
models a key can use; Werker asks each hourly, at start-up, when a
connection is added and on request. For the other providers every
catalogue model is assumed available.

- A run uses the tenant's oldest connection that offers its model.
- An admin can limit a tenant to chosen models in Admin → Models.
- A custom endpoint changes where an adapter connects. It does not add
  a new provider.
- Fireworks does not list its `*-latest` router models, so Werker does
  not offer them.

### Queue-time model check

A run whose connection does not offer its model is refused when it is
queued, not when it starts.

## Outside services

| Kind                      | What it gives a run                                                                                | Status                                                                                                                                                                                                    |
| ------------------------- | -------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GitHub (token)            | API requests (repository data, commits, CI checks) and Git clone, fetch and push through a gateway | Tested against a local fixture and synthetic tokens, not a live GitHub account                                                                                                                            |
| HTTP API                  | Requests to one saved endpoint, with the credential in a header                                    | Presets include Slack, Discord, GitLab, Cloudflare and Vercel; checked only for rejecting an invalid credential                                                                                           |
| Remote MCP server         | Tool discovery and calls                                                                           | Presets without a credential (Context7, DeepWiki, Svelte, Cloudflare Docs) listed their tools on 2026-11-17. Linear, Stripe and GitHub's MCP server were checked only for rejecting an invalid credential |
| Web search and page fetch | Tavily, Brave, Kagi, Firecrawl, Exa and Linkup                                                     | A page read and a search passed generation checks once each on 2026-11-23 through connected services                                                                                                      |

Any other endpoint can be added as a generic HTTP API or MCP
connection. A request path is relative to the saved endpoint, so an
agent cannot send a saved credential to another origin. A successful
check proves only what it tested: not that a model has credit, or that
a token can push to every repository.

## How credentials are handled

- The web app seals a key with the install's public key and cannot
  read it back. Only the worker, which holds the install's master key,
  opens it. The encryption is AES-256-GCM, bound to the tenant and the
  secret, so a sealed value cannot be moved to another tenant.
- Keys are never returned by list, check or update screens. Leaving
  the key blank when editing keeps the stored one.
- Endpoint URLs are visible metadata. Do not put secrets in them.
- Sandboxes do not receive keys. On Docker with gVisor, a sandbox gets
  a reference and a run token, and a gateway outside the sandbox swaps
  the reference for the key on the outgoing call, for that run's
  tenant only. The reference is removed with the sandbox. Git uses the
  same gateway; the GitHub token stays outside.
- On Daytona and Docker Cloud Sandboxes there is no gateway. Those
  sandboxes get no provider keys and no Git, and work that needs them
  waits.
- Code in an authorised sandbox can still use the access it was
  granted.

## Capabilities and tools

A capability is a contract Werker owns, named and versioned, such as a
classifier. It is separate from the provider that serves it, so a
provider can be swapped without changing programs that call it. An
operator binds a capability to a connection per tenant, and the worker
turns bindings into tools.

- `classify@1` labels a JSON state against questions (choice, score or
  yes/no) and returns answers. It runs through TypeSafe or OpenAI
  connections. Operator-side binding to other connections uses a
  command line tool, with no admin screen.
- `shell@1` runs a command in the run's own sandbox. Every tenant has
  it when the install has a sandbox host.
- Service tools: listing connections, requests to GitHub or HTTP APIs,
  listing and calling MCP tools, and Git commands through the gateway.

Agents call tools from Code Mode scripts, where scripts see tool names
and never providers or keys. Calls run in the worker, scoped to the
run's tenant. A factory member has an allowed-tools list: empty means
no capability or sandbox tools, and a member cannot be granted a tool
the tenant lacks.

## What is not built yet

- GitHub App installation and OAuth sign-in for connections.
- A hosted app catalogue.
- Automatic notifications (a message when a run finishes or needs an
  answer). An agent can send one through a connected API, but Werker
  does not route them.
- A screen for capability bindings, other capabilities, and capability
  calls in the audit log.
- Provider keys shared from the install to tenants, and tenants
  bringing their own sandbox host.
- Verification with live accounts for GitHub, third-party MCP servers
  and most providers.

See [self-hosting](/self-hosting) and [security](/security).
