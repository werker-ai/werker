---
title: Hosting and pricing plan
aliases: [self-hosting, cloud, white-label, credits]
---

# Hosting and pricing plan

How Werker is planned to be offered. None of this is built yet, and
the plan will change.

## Offerings

1. **Self-hosted.** Free and open source (MIT). The operator brings
   their own AI provider and sandbox accounts and adds them as
   [connections](capabilities.md). Installed with a script, in the way
   [Coolify](https://coolify.io/docs/get-started/installation) is. The
   MIT licence already allows anyone to rebrand it.
2. **Hosted white-label.** Werker runs the instance; the customer (for
   example an agency) brings its own AI provider and sandbox accounts,
   sets its own branding and domain, and charges its own clients. Flat
   fee, no credits. This follows
   [Coolify Cloud](https://coolify.io/cloud), which runs the Coolify
   dashboard while customers bring their own servers.
3. **Cloud with AI and sandboxes included.** For people who do not
   want to set up provider accounts. Paid with prepaid credits.

## Credits

- Price = provider cost × a fixed markup (markup not set).
- Prepaid only; runs stop when the balance reaches zero.
- Provider prices come from a model price list.

## From the start

- Record usage per run (model tokens, sandbox time) whoever pays for
  it. Self-hosted and white-label users see their own usage; credits
  are built on the same records.
- A connection can belong to the operator or to a customer, so the
  same code serves all three offerings.

## Order

Self-hosted first. The cloud with included AI waits until credits
work. When the hosted white-label tier ships is not decided.

## Not built

Install script, usage metering, credits, branding and custom domains,
and customers managing their own clients.
