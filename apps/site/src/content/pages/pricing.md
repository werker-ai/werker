---
title: Pricing and ways to run Werker
description:
  Self-hosting is free under the MIT licence and is the only offering
  that exists. Two hosted offerings are planned and have no prices
  yet.
updated: 2026-11-26
---

Werker is free to self-host: it is planned as open source under the
MIT licence, and a private single-server install works today. Two
hosted offerings are planned. Neither is open to anyone yet and
neither has a price.

## The three offerings

| Offering                    | Who runs the server | Whose AI provider keys | Paid how        | State                                       |
| --------------------------- | ------------------- | ---------------------- | --------------- | ------------------------------------------- |
| Self-hosted                 | You                 | Yours                  | Free            | A private single-server install works today |
| Hosted, your keys           | Werker's operator   | Yours                  | A flat fee      | Planned                                     |
| Hosted, everything included | Werker's operator   | The operator's         | Prepaid credits | Planned                                     |

## Self-hosted

You install Werker on your own Linux server, add your own AI provider
keys, run sandboxes on your own Docker host or your own account with a
sandbox provider, and add your own users. There is no licence fee and
no usage fee to Werker.

What you pay for yourself:

- The server.
- Your AI provider, at the provider's prices. Werker shows tokens and
  an estimated cost for each run, so you can see what the work costs.
- A hosted sandbox provider, if you choose one instead of your own
  Docker host.

The MIT licence allows you to change Werker and to run it under your
own name.

[Self-hosting](/self-hosting) lists what the install needs and what is
not ready.

## Hosted, your keys (planned)

The operator would run the server, the install, the domain, upgrades
and backups. You would get a tenant, which is a private workspace, and
add your own provider keys and your own users. The plan is a flat fee
with no credits, because your provider bills you directly for the AI
you use.

Your own branding and your own domain on a hosted instance have been
considered. That is not decided.

## Hosted, everything included (planned)

For people who do not want provider accounts. You would sign up, pay,
and use the operator's keys and sandboxes. The plan is prepaid
credits: a run draws on your balance, and runs stop when the balance
reaches zero. Credits are needed here because the operator carries the
cost of the models, the sandboxes and the services a run calls.

## The order things are being built in

1. Self-hosting.
2. One hosted instance used by the operator, to learn from real work
   what runs cost.
3. Hosted, your keys, for a few customers added by hand.
4. Hosted, everything included, once credits work.

## What is not built yet

- Any hosted offering. Nothing hosted is open to customers.
- Prices. None have been set.
- Sign-up. Today a tenant is created by the operator from the command
  line.
- Email, credits, payment and billing.
- AI provider keys shared by every tenant on an instance, which the
  everything-included offering needs.

[Status](/status) has the full list of what is built.
