---
title: Sandboxes
description:
  Choose where agent code runs, what network it can reach, which image
  it starts from and how much of the server it may use.
updated: 2026-12-01
aliases:
  [choose a sandbox, allowed sites, sandbox image, sandbox network]
---

# Sandboxes

Code that agents write runs in a sandbox made for that run and deleted
after it. An instance administrator sets this up in **Admin →
Sandboxes**. What a sandbox protects against, and what it does not, is
in [security](../pages/security.md).

## Choosing a provider

|                   | Docker with gVisor             | Daytona                          | Docker Cloud Sandboxes               |
| ----------------- | ------------------------------ | -------------------------------- | ------------------------------------ |
| Runs on           | Your own server                | Daytona's service                | Docker's service                     |
| You need          | gVisor, which the install adds | A Daytona API key                | A Docker ID and access token         |
| Git               | Through Werker's gateway       | With a GitHub App connection     | With a GitHub App connection         |
| Run it (previews) | No                             | Yes                              | Yes                                  |
| CPU and memory    | As set                         | Rounded up to whole CPUs and GiB | The smallest of five sizes that fits |

The install adds gVisor on Debian and Ubuntu; on other distributions
install it first. To use a hosted provider, choose it under "Sandboxes
run on", press **Save**, then add its key. The key is sealed when
saved and never shown again.

- **Daytona:** Git needs a key with `manage:secrets`. Sandboxes do not
  stop on their own: if every worker stays down they keep running, and
  costing, until you delete them in Daytona.
- **Docker Cloud Sandboxes:** make the token with "Allow Cloud
  Sandboxes access". Docker ends a session after 24 hours and calls
  the platform experimental.

## Network

- **none:** nothing. The default on your own server.
- **gateway:** only the sites you list. `.example.com` allows
  subdomains.
- **open:** every site. Hosted providers only, where it is what Admin
  picks: an open container on your server could reach your network.

Two things to know about allowed sites on hosted providers:

- A new Docker account allows every site, which beats your list.
  Werker stops with an error until you run
  `sbx --cloud policy init deny-all` for the account.
- On Daytona's tiers 1 and 2 the organisation's own restrictions
  apply, whatever Werker sets.

## Images

A sandbox starts from an image, which decides what is installed. List
the ones you want under Images and pick a default (`node:22-alpine` to
begin with). Werker starts each once, with no network, to see which
languages and tools it has, and then picks one that suits the work.
Press **Probe again** after rebuilding a tag. Private images are not
supported.

## Limits

Set CPUs, memory and processes for each sandbox, and how many may run
at once. All are off until set. On Docker with gVisor, Admin shows how
many sandboxes fit in the server's memory.

A waiting run's sandbox is stopped by default and kept, because its
files are the work so far. Workers remove sandboxes left over from
finished runs every 10 minutes.

## What has not been tested

- The allowed-sites network, and CPU and memory limits, on Daytona.
- Git on the hosted providers was checked with scripts against both on
  2026-11-28, not in a Werker run on Daytona.

How each provider is driven is in the
[engineering docs](engineering/sandboxes.md).
