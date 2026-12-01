---
title: Questions and answers
description:
  Short answers about what Werker is, what it runs on, what it costs,
  how safe it is and how far along it is.
updated: 2026-11-30
---

Short answers, each with a link to the page that has the detail.
Werker is early software: where something is planned or untested, the
answer says so.

## What is Werker?

Werker is a platform where you describe some work in plain words and
it is turned into AI agents and a workflow that run. The agents work
in sandboxes, where they can run code and produce files. See
[how Werker works](/how-it-works).

## How is it different from a workflow builder?

You describe the outcome and Werker builds the agents and the steps.
You do not connect blocks by hand first. What it builds is saved, so
you can edit it, run it again or put it on a schedule.

## Can I use it today?

Yes, on your own server. A private single-server install works.
Werker's own instance is live, but nothing hosted is open to customers
yet. See [status](/status).

## Is Werker open source?

It is planned as open source under the MIT licence. The source is not
public yet.

## What does it cost?

Self-hosting is free. You pay for your server and for your AI provider
at the provider's prices. Two hosted offerings are planned and have no
prices yet. See [pricing](/pricing).

## What do I need to self-host it?

A Linux server with Docker Engine and Docker Compose, gVisor for
running agent code, and an AI provider key that you add in the web app
after setup. Node and pnpm are not needed on the server. See
[self-hosting](/docs/self-hosting).

## Does it run on a single VPS or a bare-metal server?

Yes. The install is one server running Postgres, the web app and a
worker with Docker Compose. It has been tested on one server, running
Ubuntu 24.04 on ARM64 with 8 GB of memory.

## Which databases and services does it need?

Postgres only. Postgres is also the queue, so there is no separate
queue or cache to run. See [architecture](/docs/how-its-built).

## Which AI models can it use?

The ones your connected provider offers. You add your own provider key
in Admin → Connections. See
[connections and tools](/docs/connections).

## Where does agent code run?

In a sandbox created for that run and deleted afterwards. A sandbox
can run on your own Docker host with gVisor, on Daytona, or on Docker
Cloud Sandboxes. See [sandboxes and security](/security).

## Can an agent reach the internet?

Only if you allow it. A sandbox has no network, or reaches the sites
you allow through a gateway. How far this has been tested differs by
sandbox provider. See [sandboxes and security](/security).

## Where are my API keys kept?

In your install's database, encrypted. The web app seals a key with a
public key and cannot open it again. Only the worker can. See
[sandboxes and security](/security).

## Can several teams or customers share one install?

Yes. Each gets a tenant, which is a private workspace with its own
users, roles, keys and runs. Postgres row-level security keeps one
tenant's rows from another. See [sandboxes and security](/security).

## What happens if the server crashes during a run?

The run resumes without redoing the steps that had finished. One
limit: a run's durable state is a file on the worker's disk, so a run
cannot move to a different worker machine. See
[architecture](/docs/how-its-built).

## Can a run ask me a question?

Yes. A step that needs something only you can give pauses the run.
When you answer, the run continues from that step.

## Can I see what a run cost?

Yes. Each run shows tokens and an estimated cost per model, and a
trace of each model turn and tool call. See
[costs, traces and audit](/docs/costs-and-traces).

## Can runs start by themselves?

On a schedule, yes: every hour, day or week. Starting a run from an
incoming event, such as a webhook, is not built.

## Is it ready for production?

No. It works end to end on one machine and is live on Werker's own
server. Backups, upgrades and account recovery need further work, and
most of the backend has no automated tests. See
[is Werker for you?](/fit).

## Has it had a security audit?

No. Nothing in the project records an external audit or a penetration
test.

## What does the name mean?

Werker is Dutch for worker.
