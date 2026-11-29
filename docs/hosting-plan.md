---
title: Hosting and pricing plan
aliases: [cloud, hosted, white-label, credits]
---

# Hosting and pricing plan

How Werker is planned to be offered. The plan will change.
Self-hosting works today ([self-hosting](self-hosting.md)); the hosted
offerings are not open to anyone yet.

## Offerings

| Offering                    | Who runs the server | Whose keys     | What the customer does           |
| --------------------------- | ------------------- | -------------- | -------------------------------- |
| Self-hosted                 | The customer        | The customer's | Everything                       |
| Hosted, their keys          | Werker's operator   | The customer's | Adds keys and their users        |
| Hosted, everything included | Werker's operator   | The operator's | Signs up, pays, adds their users |

1. **Self-hosted.** Free and open source (MIT). Someone installs
   Werker on their own server, adds their own AI provider keys, runs
   sandboxes on their own Docker host with gVisor or on their own
   Daytona account, and adds their own users, who share those keys.
   The MIT licence already allows anyone to rebrand it.
2. **Hosted, their keys.** The operator runs the server, the install,
   the domain, upgrades and backups. The customer gets a tenant (a
   private workspace), adds their own provider keys and their own
   users. Flat fee, no credits. Branding and a custom domain for an
   agency (white-label) could be added to this later
   ([#35](https://github.com/werker-ai/werker/issues/35)).
3. **Hosted, everything included.** For people who do not want
   provider accounts. They sign up, pay, and use the operator's keys
   and sandboxes. Paid with prepaid credits, because the operator
   carries the model, sandbox and search costs.

A company and a single person are the same thing to Werker: a tenant
with several users, or a tenant with one
([tenancy and access](tenancy-and-access.md)). Both fit either hosted
offering.

## The first hosted instance

Planned: one instance on the operator's VPS at `app.werker.cloud` (the
[public site](site-plan.md) is at `werker.cloud`), with sandboxes on
Daytona so the small server only runs the web app, the worker and
Postgres ([Daytona](sandboxes.md#whats-built-daytona-hosted)).

- **First user is the operator.** Using it for real work, on a
  database that is not reset, builds a history of what runs cost:
  model calls, sandbox time and search calls.
- **Prices come from that history:** provider cost times a markup,
  once there is enough of it to trust.
- **Database changes there are added as new migration files**, so the
  history survives upgrades. Local development keeps folding changes
  into `001_schema.sql` while the design moves quickly.
- Not installed yet. The earlier test install on that server was
  removed on 2026-11-17.

## What each hosted offering still needs

| Needed                                    | Their keys | Everything included |
| ----------------------------------------- | ---------- | ------------------- |
| A tenant created without the command line | Yes        | Yes                 |
| Sandbox cost recorded per run             | Yes        | Yes                 |
| Model keys shared with every tenant       | No         | Yes                 |
| Search and other service costs recorded   | No         | Yes                 |
| Sign-up, with email                       | No         | Yes                 |
| Credits and payment                       | No         | Yes                 |

- Today the operator creates a tenant with `pnpm add-user`.
- Sandboxes are already shared by every tenant on an instance, so on a
  hosted instance their cost lands on the operator's Daytona account,
  whichever offering the tenant is on.
- Model keys belong to one tenant each. A key every tenant can use (an
  instance connection) is not built
  ([#10](https://github.com/werker-ai/werker/issues/10)).
- What is recorded is in
  [audit log, costs, run traces and analytics](observability.md).

## From the start

- Record usage per run (model tokens, sandbox time, service calls)
  whoever pays for it. Self-hosted and hosted customers see their own
  usage; credits are built on the same records.
- A connection can belong to the operator or to a customer, so the
  same code serves every offering.

## Open work

Credits and payment:
[#12](https://github.com/werker-ai/werker/issues/12). Instance model
connections: [#10](https://github.com/werker-ai/werker/issues/10).
Sign-up and email:
[#32](https://github.com/werker-ai/werker/issues/32). Tenants' own
sandbox host: [#11](https://github.com/werker-ai/werker/issues/11).
White-label, branding, custom domains and the order of offerings:
[#35](https://github.com/werker-ai/werker/issues/35). Deployment:
[#2](https://github.com/werker-ai/werker/issues/2). Backups:
[#3](https://github.com/werker-ai/werker/issues/3).
