---
title: Getting started
description:
  Install Werker on a Linux server, connect a model provider, choose
  where agent code runs and describe your first piece of work.
updated: 2026-12-01
aliases: [quick start, first run, setup code, tutorial]
---

# Getting started

You describe some work. Werker makes the agents that do it, runs them
in a sandbox and gives you the result. This page goes from a Linux
server to a first result.

Werker is early. You can only use it by running it yourself, and each
page says what has not been tested. The
[status page](../pages/status.md) lists everything built and not
built.

## 1. Install it

You need Docker Engine, Docker Compose v2 and an account with an AI
provider.

```sh
git clone https://github.com/werker-ai/werker.git
cd werker
deploy/install.sh
```

The script prints how to reach the app and a setup code. If you use
Coolify, follow [its steps](self-hosting.md#on-coolify) instead.
[Self-hosting](self-hosting.md) covers what the script does and a
public domain.

## 2. Create your account

Open the app, enter the setup code and choose an email and password.
You become the first administrator. Setup closes after that, and
public sign-up stays off.

## 3. Connect a model provider

Open **Admin → Connections**, choose **Add connection**, pick a
provider and paste its API key. Only OpenAI and Fireworks have been
used with a real key. The models you can now use are in **Admin →
Models**. [Connections](connections.md) has the rest.

## 4. Check where code will run

Agents write and run code in a sandbox. The Docker install uses gVisor
on the same server, with no network. Work that reads the web needs a
network setting that allows the sites, in **Admin → Sandboxes**. See
[sandboxes](sandboxes.md).

## 5. Describe some work

Open **New** and say what you want done. Something small that needs no
network:

```text
Write a Node.js script that makes a CSV of 200 made-up orders over six months, then summarise sales by month as a table and a chart. Keep the CSV.
```

Werker may ask questions, then shows a brief: what it will make, what
done means and what it assumed. Press **Approve and start**, or **Just
do it now** to skip both.

Watch the run live. The result is a summary with the files it kept.

## Next

- [Examples](examples.md) has prompts for repeating work, workflows
  and teams.
- [Agents and workflows](agents-and-workflows.md) covers running
  something again, editing it and putting it on a schedule.

## If it does not work

- **The page lists things to set up:** the work needs something not
  connected, such as a sandbox or a service. Set it up, then continue.
- **A run is refused when it is queued:** the connection does not
  offer the model you picked.
- **A connection test reports "No worker answered":** the worker is
  not running. Look at its logs
  ([operations](self-hosting.md#operations)).

To work on Werker's own code, start with
[development](engineering/development.md).
