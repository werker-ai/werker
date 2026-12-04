---
name: ui-motion
# prettier-ignore
description: Use when apps/app markup adds or removes something that moves the layout, to transition it with apps/app/src/lib/motion.ts.
---

# UI motion

Something appearing or disappearing should not make the page jump.
When an element enters or leaves and the layout around it changes,
give it a transition.

## Use the shared functions

Every transition lives in `apps/app/src/lib/motion.ts`. Each one reads
`prefersReducedMotion` and runs in 0 ms when reduced motion is on, so
a component never checks it itself. Import from there; do not call
`svelte/transition` with your own durations in a component.

| Function       | What it is for                                                     | Used in                                                                 |
| -------------- | ------------------------------------------------------------------ | ----------------------------------------------------------------------- |
| `slide_open`   | A block that appears or goes, so the space around it resizes.      | `composer.svelte` (picks row), `trace-tab.svelte`, `context-tab.svelte` |
| `chip_change`  | A small item added to or removed from a row.                       | `composer/picked-chips.svelte`                                          |
| `line_enter`   | A line of progress arriving under the last one.                    | `creation/creation-lines.svelte`                                        |
| `trace_enter`  | A card arriving at the top of a list.                              | `observability/trace/trace-tab.svelte`                                  |
| `wait_show`    | A busy indicator, shown only once a wait is long enough to notice. | `shell/navigation-progress.svelte`                                      |
| `overlay_show` | A layer over the whole page, such as where files can be dropped.   | `composer/drop-overlay.svelte`                                          |

A list whose items reorder uses `animate:flip` with
`duration: prefersReducedMotion.current ? 0 : 220`, as
`trace-tab.svelte` does.

If none fits, add a named function to `motion.ts` (same shape: a
duration of 0 under reduced motion, `cubicOut`, about 150–250 ms) and
add it to the table above.

A change between pages or tabs is already animated
(`apps/app/src/lib/page-motion.ts`,
`apps/site/src/content/docs/engineering/ui.md`): do not add a
transition to a whole page. A list whose rows open a page gets the
name moving into the title from a column with the key `name`.

## Where to put it

- On the element whose presence changes the height: the wrapper inside
  the `{#if}` that adds a row, not the parent that stays.
- `transition:` when it both enters and leaves; `in:` when leaving is
  instant or the element is replaced.
- On each item inside a keyed `{#each}`, so adding one item animates
  that item only.
- Not on whole pages or on content the person is reading or typing
  into.

## Not covered yet

- A text area growing as its text wraps changes height without a
  transition (`composer.svelte`).
- A row of chips wrapping onto a second line jumps.

## Check

Look at the change in a browser once with motion and once with reduced
motion switched on in the system or DevTools (Rendering → Emulate CSS
`prefers-reduced-motion`). Component tests do not show motion.
