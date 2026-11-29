---
name: chrome-check
# prettier-ignore
description: Use when checking a Werker UI change in Chrome on the local dev app before reporting it done, with screenshots.
---

# Checking a change in Chrome

The user's Chrome is signed in to the local dev app. A change to a
page is not done until it has been seen there.

## Rules

- Work in a new tab and close it after; never in the user's tabs.
- Check what the change claims, with data that shows the case: many
  rows, many files, several teams, both themes if colours changed.
- Do not click anything that sends, deletes, spends money or cannot be
  undone unless that is the task. If it is, say what you did and set
  it back where you can.
- Report screenshot paths, what was checked, and anything you created
  (factories, runs) for the user to delete.
- Look up IDs for URLs read-only.

## Traps

- A slow page during development may be the dev server rebuilding.
  Time it before blaming code.
- Browser dialogs (`alert`, `confirm`) block the browser tools; avoid
  triggering them.
