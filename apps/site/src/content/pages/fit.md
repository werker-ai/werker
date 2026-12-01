---
title: Is Werker for you?
description:
  Who Werker suits today, who should wait, and the reason for each,
  based on what is built and what is missing.
updated: 2026-11-30
---

Werker suits you today if you want to try describing work and having
agents do it in sandboxes, on a server you control, and you can live
with early software. It does not suit you yet if you need a hosted
service or something to depend on in production.

## It may suit you today if

- **You want to describe the outcome, not wire a workflow by hand.**
  You say what you want done; Werker builds an agent, or a workflow of
  several agents, and runs it. There is no canvas of blocks to connect
  first.
- **The work needs code to run, not only API calls.** Each run gets a
  sandbox where agents run commands and produce files, and the files a
  run keeps come back to you.
- **You want it on your own server with your own keys.** One Linux
  server with Docker is enough. Your AI provider keys stay in your
  install, sealed so that the web app cannot read them back.
- **You want to see what a run did and what it cost.** Tokens and an
  estimated cost per run, a trace of each model turn and tool call,
  and an audit log are built.
- **You are comfortable on a command line** and will reach a private
  install through an SSH tunnel.
- **You can accept breaking changes.** The design is still changing.

## Wait if

| You need                                                          | Why Werker is not ready                                                                                          |
| ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| A hosted service you sign up for                                  | Nothing hosted is open, and sign-up, billing and credits are not built                                           |
| Public HTTPS from the install script                              | The script's HTTPS option has not issued a real certificate; Werker's own instance is live over HTTPS on Coolify |
| Backups, restore and upgrades you can rely on                     | These need further work; there is no tested upgrade path                                                         |
| Account recovery by email                                         | Not built                                                                                                        |
| More than one worker machine                                      | A run's durable state is a file on the worker's disk, so a run cannot move to another machine                    |
| Runs started by incoming events, such as a webhook or a new issue | Triggers are not built; runs start from the web app, a schedule or a script                                      |
| Sign-in with OAuth to outside services                            | Connections use keys or tokens you paste in                                                                      |
| A long record of reliability                                      | Generated workflows have been measured on a small set of cases, each run once                                    |
| Software that has had a security review                           | Nothing in the project records one                                                                               |

## What kind of work fits

Work that fits is work you can describe in a few sentences, that ends
in a file or a written result, and that a person could check. The
cases the project measures itself on are of this kind: looking up a
package and writing a report file, analysing a CSV file and drawing a
chart, writing a small program with its tests and running them, and
labelling a set of items.

Work that does not fit yet: anything that must react to outside events
as they happen, and anything where an agent's mistake costs more than
someone's time to review the result.

## If you are evaluating on someone's behalf

These pages hold the facts to check:

- [Status](/status): each built thing, with how far it has been
  tested.
- [Self-hosting](/docs/self-hosting): requirements and what the
  install does.
- [Sandboxes and security](/security): isolation, network access, keys
  and workspaces.
- [Architecture](/docs/how-its-built): the processes, the database and
  the known limits.
- [Pricing](/pricing): what is free and what is planned.

Every page is also available as markdown at its address plus `.md`,
and the whole site as one file at `/llms-full.txt`.
