---
title: Connections and integration onboarding
aliases: [integrations, provider keys, GitHub, MCP, notifications]
---

# Connections and integration onboarding

What a newly installed Werker needs before a factory can do useful
work: connect accounts, store credentials, expose usable tools, and
recover when access expires.

## Scope and status

Connections cover model providers, GitHub and general apps, HTTP APIs
and remote MCP servers. They use direct keys and tokens, with named
connections, connection checks, credential replacement and
disconnection, and service connections usable from runs.

Not built: browser OAuth and a hosted app catalog such as Composio
([#14](https://github.com/werker-ai/werker/issues/14)), connected CLI
provisioning and automatic notification routing
([#39](https://github.com/werker-ai/werker/issues/39)). A generic API
or MCP connection can provide access to an app without a built-in app
adapter.

## Email

One SMTP connection for the whole instance, not per tenant, set by an
instance administrator in **Admin → Email**. Presets fill in the
server for Resend, Brevo and Mailgun; any other SMTP server can be
typed. Verifying the sending domain is done with the provider.

- The password is sealed to the install's public key, so only a worker
  can open it. Changing the server or username needs it again: a
  stored password is never sent to a server it was not entered for
  (`packages/db/sql/002_email.sql`).
- Email is queued in Postgres (`emails`) and sent by a worker, which
  claims each one (`packages/runtime/src/email.ts`). An email queued
  with more than one attempt is tried again after 1 minute, then
  after 10. Addresses are kept 30 days after it is sent or given up
  on; the words are removed at once.
- The connection is always encrypted (TLS or STARTTLS) and the
  server's certificate is checked.
- **Send test** sends one email through the same queue.

Nothing else sends email yet: no waiting list, invites or password
recovery ([#32](https://github.com/werker-ai/werker/issues/32)).
Bounces reported after the server accepts an email are not read.

## Starting on a VPS

[Self-hosting](self-hosting.md) creates the install's internal secrets
and takes the first administrator through account setup. Connections
belong to a tenant; they are not global provider environment
variables. `pnpm connect` is available for operator setup; the web app
needs no shell or `.env` edit.

**Admin → Connections** lists the tenant's connections, with a search
and filters by category and status. The flow is:

1. Choose **Add connection** and pick a service from the searchable
   catalogue. An admin can also open the command palette (Ctrl K) from
   any page and choose **Connect a service…** for the same catalogue.
2. Enter the key or token in the private form, not in a conversation.
   A listed service supplies its own endpoint and authentication, so
   its form asks only for a name and a credential.
3. Werker checks access and saves the connection.
4. Inspect its status, test again, reconnect or disconnect it from the
   connected list.

The catalogue is a fixed list in
`apps/web/src/lib/connection-catalog.ts`, not a hosted app directory.
Each entry is saved through an implemented adapter: a model provider,
`github`, `http` or `mcp`. Listed services are presets for those
adapters (for example Slack and GitLab as HTTP APIs; Linear, Stripe
and GitHub's MCP server as remote MCP). **HTTP API** and **Remote MCP
server** take any other endpoint. Context7, DeepWiki, Svelte and
Cloudflare Docs need no credential.

A successful connection check only establishes the access it tested.
It does not prove a model has credit, a GitHub token can push every
repository, or an app permits every action. Missing scopes and expired
credentials still need actionable errors during a run. TypeSafe has no
model-listing check; checking that connection makes a small
classification request and can incur provider usage.

### Models

Provider adapters: OpenAI, Anthropic, Google Gemini, OpenRouter,
Mistral, Groq, xAI, Fireworks and TypeSafe. Only OpenAI and Fireworks
have been used with a real key, and only those two report which models
a key can use (`GET /models`). A custom endpoint changes where an
adapter connects; it does not add a provider or a model catalogue, and
a new provider needs a working adapter. Model keys stay on the server.
Model selection and tenant model restrictions are in
[capabilities](capabilities.md#whats-built).

The first OpenAI or TypeSafe connection is also bound as the tenant's
classifier (`classify@1`). Changing that binding later needs the
operator CLI, because the binding screen is not built
([capabilities](capabilities.md)).

### GitHub

Two kinds of GitHub connection; both stay available.

- **Token:** a GitHub token pasted into the form. Repository names can
  limit its use; the token's own GitHub permissions remain the upper
  bound.
- **GitHub App:** Admin → Connections → GitHub App → Continue to
  GitHub registers a private App on the signed-in GitHub account from
  a manifest (`packages/connections/src/github-app.ts`): no webhook, a
  description saying what it is for, and permissions metadata, checks
  and statuses read, contents and pull requests write. GitHub returns
  a code to `/admin/github-app/created`, which exchanges it for the
  App's ID and private key; the web app seals the key at once and
  saves a `github` connection with `config.app`, then opens GitHub's
  install screen, where the repositories are chosen. GitHub returns to
  `/admin/github-app/installed`, and a worker checks the App. Both
  returns are browser redirects, so a local Werker needs no public
  address. The `installation_id` GitHub adds is not used: the worker
  finds the App's one installation itself (a private App installs only
  on its owner's account).
- In the worker, an App's private key is swapped for an installation
  token (a JWT, then `POST /app/installations/<id>/access_tokens`),
  which GitHub expires after an hour and Werker renews five minutes
  before. A connection's repository names limit the token itself.
  `connection_request`, the gateway and hosted sandboxes' Git use it
  unchanged.

API access covers repository metadata, Renovate PRs, commits and CI
checks. Reading a PR does not imply permission to push a branch.

### HTTP APIs and MCP

A generic HTTP connection names its endpoint, authentication method
and optional test path. For example, a Slack API connection can use
`https://slack.com/api` with `/auth.test`; a Discord bot can use
`https://discord.com/api/v10` with `/users/@me` and an Authorization
header whose private value includes the `Bot` prefix. The HTTP check
verifies the response status, and fails when a JSON response body has
`ok: false`, which is how Slack reports a rejected token with
HTTP 200. It does not read other application-specific success fields
or prove all action permissions.

Requests are relative to the saved endpoint: an agent must not be able
to move a saved credential to a different origin. A remote MCP
connection adds protocol negotiation, tool discovery and tool calls.
Service credentials are resolved in the worker, not returned in tool
schemas or ordinary connection metadata.

These paths can support email, Slack, Discord or other services that
provide a suitable API or MCP server. They do not automatically
configure an account, webhook, recipient or messaging policy.

## Credentials and sandbox access

Werker encrypts tenant credentials so that only a holder of the
installation master key can open them. The web app seals a credential
with the matching public key and cannot read it back; the worker holds
the master key, so it runs **Test connection** and every other use of
a stored credential. List, check and update responses never return
credentials, and replacing a key does not show the old one. A blank
key on edit keeps the existing credential, including when an
administrator changes its endpoint. Such an edit is saved first and
then checked by the worker, because the web app cannot open the
credential to check it beforehand; a failed check is reported and
recorded on the connection. The form warns that the saved credential
will be sent to the newly chosen endpoint. Which service holds which
key is in
[self-hosting](self-hosting.md#which-service-holds-which-secret).
Instance-level sandbox keys are sealed the same way
([sandboxes](sandboxes.md#whats-built-daytona-hosted)).

Endpoint URLs are visible metadata, not secret storage. Do not paste
passwords, tokens or secret webhook URLs into that field. The current
HTTP connector supports credentials in headers, not secret URL paths.

Sandbox Git operations go through a Git-aware gateway:

1. The worker grants a run access to a GitHub connection.
2. The sandbox receives its run-scoped gateway credential.
3. Git clone, fetch and push use the gateway's Git endpoint.
4. The gateway checks repository access and authenticates the upstream
   GitHub request. The GitHub token stays outside the sandbox.
5. Run cleanup removes the grant. Git entries also expire after 30
   seconds and are refreshed from current connection settings during
   lease renewal. Disconnecting or narrowing access therefore takes
   effect within that window even if a worker loses its connection. An
   already dispatched upstream operation may still finish.

An ordinary HTTPS forward proxy cannot inject authentication into an
encrypted Git connection, so Git smart HTTP has its own endpoint.
Redirects do not forward a credential to another destination. A
credential helper handing the sandbox a short-lived token was not
chosen, because sandbox code could obtain the token. The gateway is
only on Docker with gVisor
([sandboxes](sandboxes.md#network-and-key-references-the-gateway)). On
Daytona and Docker Cloud Sandboxes, the provider's own proxy adds a
GitHub App connection's installation token instead, and the sandbox
holds a placeholder
([sandboxes](sandboxes.md#what-the-built-providers-support)).

Keeping tokens outside a sandbox prevents direct token disclosure; it
does not stop code in an authorized sandbox from using its granted
access. Token permissions and any chosen repository restrictions still
matter.

## Connection availability

Connections are tenant-wide. A task names the repository, account or
destination it needs. Factory member tool restrictions still apply.

The Code Mode tools are:

- `connections_list`: service connection IDs and metadata, no keys.
- `connection_request`: GitHub or HTTP requests with a method,
  relative path and optional JSON body.
- `mcp_list_tools` and `mcp_call_tool`: discover and call remote
  tools.
- `github_git`: command recipes for clone, fetch and push: through the
  gateway, or on Daytona and Docker Cloud Sandboxes through a GitHub
  App connection. Requires shell access; it does not install Git in
  the sandbox.

Mutating requests are not marked replay-safe. Interrupted external
actions still require reconciliation rather than an automatic retry.

Per-factory connection assignment is not built
([#15](https://github.com/werker-ai/werker/issues/15)).

## Notifications versus agent actions

These are different capabilities:

- **Werker notifications:** send a configured message when a run
  finishes, fails or needs an answer. This needs event routing,
  destinations and delivery handling in the product.
- **Agent actions:** a task itself sends an email or message through a
  connected service. This needs usable integration tools and the
  service's permissions.

A Slack token or Discord webhook alone does not implement either
experience. Generic API/MCP tools address the second; automatic
notification routing is not built
([#39](https://github.com/werker-ai/werker/issues/39)). Dedicated
WhatsApp or other channel onboarding remains separate from
model-provider setup.

## Dependency-update factory

A daily dependency-update procedure (repo discovery, one parallel job
per repo, local checks, pushes, CI monitoring, repairs or reverts, a
grouped report) needs more than connections. One job per item is
built: a saved workflow's last step can run once per item the step
before lists, such as each open pull request, with jobs that read only
([once per item](agents-workflows-factories.md#once-per-item)). What
is missing: [#40](https://github.com/werker-ai/werker/issues/40).
