---
name: commit-groups
# prettier-ignore
description: Use when asked to commit Werker work, to split it into logical commits that each hold one change, without pushing.
---

# Commits in logical groups

Commit only when the user says so. Never push, never rewrite pushed
history, never touch a stash that is not yours, never commit secrets.

## Grouping

- Group by change, not by folder: one feature, one rename, one fix
  each. Split by package only when a change cannot be split, and say
  in the message which commit does not build on its own.
- A file with hunks for two changes can be staged one change at a time
  (stage a patch of the hunks you want).
- Messages follow the repo's own style (read the recent log). Say when
  data is deleted or a behaviour changes.

## Traps

- **What is already staged goes in.** A `git mv` or `git rm` done
  earlier, by you or a subagent, rides into the next commit whatever
  you add. Look at the staged diff before every commit.
- **Another session may share the tree.** Do not unstage, reset or
  stash work you did not make.
- **New files are not in `git diff --stat`.** Count them when
  reporting totals.

Finish with a clean working tree and report the hashes and subjects.
