---
title: Connections and integration onboarding
aliases: [integrations, provider keys, GitHub, MCP, notifications]
---

# Connections and integration onboarding

This work starts with what a newly installed Werker needs before a
factory can do useful work: connect accounts, store credentials,
expose usable tools, and recover when access expires. A connection
list alone is not that flow.

## Scope and status

The requested scope is model providers, GitHub and general app, HTTP
API and remote MCP connections, using Nod as a reference rather than
porting its implementation. Changes are to remain uncommitted until
reviewed.

The implementation in this change uses direct keys and tokens. It
extends the existing provider onboarding with named connections,
connection checks, credential replacement and disconnection, and makes
service connections usable from runs. It is spike quality; synthetic
adapter tests are not proof of live account access.

GitHub App installation, browser OAuth, a hosted app catalog such as
Composio, connected CLI provisioning and automatic notification
routing are separate follow-on work, not implemented by a token entry
form. A generic API or MCP connection can provide access to an app
without a built-in app adapter.

## Starting on a VPS

[Self-hosting](self-hosting.md) creates the install's internal secrets
and takes the first administrator through account setup. Connections
belong to a tenant; they are not global provider environment
variables. The existing `pnpm connect` command remains available for
operator setup, but using the web app should not require a shell or
`.env` edit.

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
server** take any other endpoint. Presets that need no credential
(Context7, DeepWiki, Svelte, Cloudflare Docs) listed their tools
through Werker's MCP client on 2026-11-17; the others were checked
only for rejecting an invalid credential, not with a live account.

A successful connection check only establishes the access it tested.
It does not prove a model has credit, a GitHub token can push every
repository, or an app permits every action. Missing scopes and expired
credentials still need actionable errors during a run. TypeSafe has no
model-listing check; checking that connection makes a small
classification request and can incur provider usage.

### Models

Keep Werker's implemented provider adapters and model discovery.
Adding a new provider requires a working adapter, not merely another
label in a select menu. Model keys stay on the server. Existing model
selection and tenant model restrictions remain in use.

### GitHub

The direct connection uses a GitHub token. Repository names can limit
its use; the token's own GitHub permissions remain the upper bound.
API access covers repository metadata, Renovate PRs, commits and CI
checks. Reading a PR does not imply permission to push a branch.

A GitHub App would add an installation flow, repository selection and
short-lived installation tokens. Werker would hold the App private key
outside the sandbox and obtain tokens when needed. This is a future
authentication method, not something the direct-token flow already
does. It need not change the tools an agent uses.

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
a stored credential. Retain that storage, worker-only decryption and
tenant boundaries. Never return credentials from list, check or update
responses. Replacing a key should not require showing the old one. A
blank key on edit retains the existing credential, including when an
administrator changes its endpoint. Such an edit is saved first and
then checked by the worker, because the web app cannot open the
credential to check it beforehand; a failed check is reported and
recorded on the connection. The form warns that the saved credential
will be sent to the newly chosen endpoint.

Endpoint URLs are visible metadata, not secret storage. Do not paste
passwords, tokens or secret webhook URLs into that field. The current
HTTP connector supports credentials in headers, not secret URL paths.

For sandbox Git operations, the intended path is a Git-aware gateway:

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
encrypted Git connection. Git smart HTTP needs an explicit endpoint,
not just another allowed hostname. Redirects must not forward a
credential to an unintended destination.

An alternative is a credential helper that gives the sandbox a
short-lived token. That is simpler, but sandbox code could obtain the
token. Nod uses another approach for connected CLIs: a separately
installed executable running as its own user, given a clean
environment containing only its declared credentials. Neither that
runner nor a Git credential helper is required by Werker's design.

Keeping tokens outside a sandbox prevents direct token disclosure; it
does not stop code in an authorized sandbox from using its granted
access. Token permissions and any chosen repository restrictions still
matter.

## Connection availability

Connections are tenant-wide in this implementation. A task names the
repository, account or destination it needs. Existing factory member
tool restrictions still apply.

The Code Mode tools are:

- `connections_list`: service connection IDs and metadata, no keys.
- `connection_request`: GitHub or HTTP requests with a method,
  relative path and optional JSON body.
- `mcp_list_tools` and `mcp_call_tool`: discover and call remote
  tools.
- `github_git`: Git gateway URL and authenticated command recipes for
  clone, fetch and push. Requires an available gateway sandbox and
  shell access; it does not install Git in the sandbox.

Mutating requests are not marked replay-safe. Interrupted external
actions still require reconciliation rather than an automatic retry.

Per-factory connection assignment is an optional future permissions
feature, not a prerequisite for connecting a service. It should not be
presented as necessary merely because other products offer it.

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
notification routing remains planned. Dedicated WhatsApp or other
channel onboarding remains separate from model-provider setup.

## Dependency-update factory: remaining prerequisites

The daily `update-deps` skill motivated this work. Its full procedure
includes repo discovery and selection, one parallel job per selected
repo, sequential dependency updates within that job, local checks,
pushes, CI monitoring, repairs or reverts, and a grouped report.
Connection onboarding addresses only part of what it requires:

- **Procedure setup:** there is no automatic import of a Pi
  `SKILL.md`. Saved instructions can carry the procedure, but Pi's
  question and background-worker tools need mapping to Werker's
  decisions and job dispatch.
- **Repository source:** choose between local checkouts and fresh
  clones. A VPS cannot inspect `/home/scott/repos` on another machine;
  a clone cannot report that local checkout's dirty tree or branch.
- **Development environment:** Git, Node, pnpm, browsers and any
  services needed by each repo's checks. The default sandbox image is
  not a prepared development workstation.
- **Dynamic job dispatch:** create one isolated job per selected repo,
  rather than requiring a fixed member for each repository.
- **Workspace continuity:** a factory turn is a run; completing it
  removes its sandbox. Unfinished checkouts need an explicit handoff
  if work spans turns. A single run can keep its checkout throughout.
- **Daily factory triggers:** existing schedules target saved agents
  and workflows, not factory conversations. Repo selection should
  still wait for the user's answer unless the user changes that rule.
- **CI monitoring:** GitHub Actions and external check runs both need
  handling, including absent checks, long waits and failed log access.
  A connected GitHub API enables the requests, not a complete CI
  watcher or durable waiting policy.
- **Recovery:** record the repository, update group, base and pushed
  SHAs, CI results, repair attempts and final disposition. Durable
  model execution alone cannot determine whether a push completed just
  before a crash.
- **Overlap handling:** avoid two active update jobs for the same
  repository, including manual reruns and paused daily runs.
- **Shared knowledge:** maintain reviewed repo-specific lessons, not
  only the last procedure a saved agent reported as equipment.

Existing decisions and reports can cover the human selection and
results in plain text. The original direct-to-main process need not be
replaced with a PR-only process. Do not publish packages or perform
real updates merely to validate connection onboarding.

## Verification

Focused tests cover private form fields and permissions, connection
CRUD and stale-check handling against the PostgreSQL schema, tenant
isolation, HTTP/MCP transport behaviour and Git smart HTTP
clone/fetch/push against a local fixture. They use synthetic
credentials, not live accounts.

Those checks do not establish that a real GitHub account, third-party
MCP server or production sandbox image is configured correctly. Live
account and sandbox verification remains part of installation
acceptance; no repositories were updated or real messages sent by this
implementation work.

## Nod reference

The inspected reference is the sibling Nod checkout, not a runtime
dependency. Relevant sources there are:

- `src/server/models.ts`: model connection lifecycle.
- `src/server/integrations.ts`: connected app accounts.
- `src/server/discovered-connections.ts`: MCP, HTTP and CLI access
  paths and private credential setup.
- `src/providers/docker/`: the isolated connected CLI execution path.
- `docs/src/content/docs/connect/models.mdx`: provider onboarding.
- `docs/src/content/docs/connect/apps.mdx`: Composio-backed app
  catalog and account management; it requires a connection service.
- `docs/src/content/docs/connect/mcp-api-cli.md`: alternative service
  access paths and credential handling.

Borrow the usable lifecycle: connect, verify, expose tools, reconnect
and disconnect. Keep Werker's own package boundaries, tenant model,
sandbox gateway and Svelte UI. Nod's entire trust system, provider
catalog and hosted infrastructure are not implied requirements.
