---
name: docs-not-rules
# prettier-ignore
description: Use whenever you read a Werker doc to answer, plan or recommend, and whenever you write or edit one, so docs are read as descriptions that may be out of date and written as dry facts, not as rules.
---

# Docs describe; the code and the user decide

The docs in `apps/site/src/content/docs/` describe Werker. They can be
wrong or out of date. The code, the app's UI and the user's answers
are what is true. The user sets the rules.

## Reading a doc

- Treat a claim as unverified until you have read the code or the UI
  that does it. Check before you repeat it to the user.
- Quote a doc only as "the doc says", never as a reason the user's
  idea cannot work. If a doc stands in the way of what the user wants,
  say what the code does and ask; do not argue from the doc.
- A doc that disagrees with the code is a bug in the doc. Say so, with
  both places, and fix it when asked.
- A setting or option in a doc is not a default or a requirement
  unless the code makes it one. Read the default in the code.
- Do not search history to find who decided something unless asked.

## Writing a doc

Say what a thing is and what it does. Nothing else.

- No history: no dates of incidents, "was", "used to", "no longer",
  "originally", who decided or asked for it, or why it changed.
- No defence: no justifications, warnings or rules that no code
  enforces.
- No claims about a provider's own behaviour (Daytona, Docker,
  Coolify, a model API). Say what Werker's code sends or does, and
  link the provider's docs.
- Engineering pages: no UI walkthroughs (layout, colours, sizes,
  buttons); name the component file. No lists that repeat the code
  (audit actions, test files, chains of function names).
- User pages: the labels the app shows, from
  `apps/app/src/lib/messaging/`, not database values.
- One fact in one place; link instead of repeating.
- Keep dated test results ("passed on DATE", "not tested") and
  measurements: they say how far something is checked.
- Check every name, path, number and default you write against the
  code.

Where a page goes and how to build it: `.agents/skills/docs/SKILL.md`.
