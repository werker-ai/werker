# Security

Werker runs code that AI agents write, and stores provider keys for
the people who use it. Please report a vulnerability privately, not in
a public issue.

## Reporting

Use
[Report a vulnerability](https://github.com/werker-ai/werker/security/advisories/new)
on this repository (GitHub's private vulnerability reporting). Include
what an attacker can do, the steps to reproduce it, and the commit or
version you tested.

## Scope

In scope:

- Escaping a run's sandbox, or one run reaching another's files.
- Reading another workspace's data, or acting as another user.
- Getting a stored provider key or connection credential in plain
  text, from the web app, a sandbox or the logs.
- Code execution on the web app or the worker.

Werker is early and not hardened for public deployment
([status](https://github.com/werker-ai/werker/issues/59)). Reports
about the gaps it already lists are still welcome.

## Supported versions

Only the `main` branch. There are no releases yet.
