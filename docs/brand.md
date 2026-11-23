---
title: Logo and colours
aliases: [brand, logo, mark, wordmark, favicon, colours, theme tokens]
---

# Logo and colours

## The mark

A W drawn as five nodes joined by four handoffs. The last node is the
result and is the only one that takes the accent colour.

- Geometry, in a 48 by 48 box: nodes at (6,12), (16,36), (24,18),
  (32,36) and (42,12); node radius 5.5; line width 4.5 with round
  joins and caps. Source: `apps/web/src/lib/components/logo.svelte`.
- Wordmark: "werker", lowercase, weight 600, -5% tracking. The logo
  sheet specifies Space Grotesk. Only the public page at `/`
  (`apps/web/src/routes/+page.svelte`) loads it, as the `font-display`
  token, for its wordmark and headings; everywhere else the wordmark
  is set in the app's own sans font.
- On a light ground the mark is one ink with no accent node (the logo
  sheet's rule), unless it sits on a graphite tile.

## Logo colours

Tokens in `apps/web/src/routes/layout.css`, used only by the logo:

| Token            | Value     | Use                      |
| ---------------- | --------- | ------------------------ |
| `--brand`        | `#d7ff3a` | The accent (result) node |
| `--brand-ground` | `#15171a` | The graphite tile        |
| `--brand-ink`    | `#eceef0` | The mark on graphite     |

The lime accent is not a UI colour: on white it fails text contrast,
so buttons, links and badges keep the theme tokens below.

## Where the logo appears

- Sidebar header (`tenant-switcher.svelte`): the tile, then the
  wordmark and the tenant's name. Collapsed, the tile alone.
- Sign-in page: tile and wordmark above the card.
- Public page at `/`: tile and wordmark in the header. The example run
  in its hero repeats the mark's rule: nodes joined by handoffs, and
  only the result node takes the accent.
- Favicon: `apps/web/static/favicon.svg`, the graphite tile.

## Placement variants

`logo.svelte` takes `variant`; `default_variant` in that file sets
what the app uses. In use: `graphite`.

| Variant    | What it is                                                     |
| ---------- | -------------------------------------------------------------- |
| `graphite` | Light mark on a graphite tile, lime result node                |
| `lime`     | Graphite mark on a lime tile                                   |
| `ink`      | No tile, one ink; the result node turns lime in the dark theme |
| `ring`     | No tile, one ink; the result node is a ring                    |

In the dark theme the graphite tile is close to the sidebar's own
colour, so `graphite` reads there as a bare mark.

## Mark variations explored

Twelve drawings of the W were compared on 2026-11-17
([sheet](assets/werker-mark-variations.html)). The app keeps the
first; none of the others is adopted.

1. Node W: the mark in use.
2. Fine graph: thin lines, big nodes.
3. Heavy letter: one thick stroke, only the result node.
4. Full-height W: the middle peak as tall as the arms.
5. Rising result: the last arm climbs higher and its node is larger.
6. Hollow nodes: open rings, only the result filled.
7. Stations: square nodes and mitred lines.
8. Constellation: dots with faint links.
9. Wave: one smooth line ending in the result.
10. Two-weight: quiet lines, solid nodes.
11. Tapered: nodes grow along the path.
12. Result ring: the mark in use, with a halo on the result node.

At 20px, 3, 5 and 9 stay legible; 2, 6, 8 and 10 do not.

## Theme colours

The UI uses the shadcn-svelte zinc theme: neutral greys, no hue of its
own. Tokens are in `apps/web/src/routes/layout.css` (`:root` for
light, `.dark` for dark). Hex values are the nearest sRGB colour.

| Token         | Light                                  | Dark                                   |
| ------------- | -------------------------------------- | -------------------------------------- |
| `background`  | `oklch(1 0 0)` white                   | `oklch(0.141 0.005 285.823)` `#09090b` |
| `foreground`  | `oklch(0.141 0.005 285.823)` `#09090b` | `oklch(0.985 0 0)` `#fafafa`           |
| `primary`     | `oklch(0.21 0.006 285.885)` `#18181b`  | `oklch(0.92 0.004 286.32)` `#e4e4e7`   |
| `secondary`   | `oklch(0.967 0.001 286.375)` `#f4f4f5` | `oklch(0.274 0.006 286.033)` `#27272a` |
| `muted`       | same as `secondary`                    | same as `secondary`                    |
| `accent`      | same as `secondary`                    | same as `secondary`                    |
| `border`      | `oklch(0.92 0.004 286.32)` `#e4e4e7`   | white at 10%                           |
| `destructive` | `oklch(0.577 0.245 27.325)` red        | `oklch(0.704 0.191 22.216)` red        |
| `success`     | `oklch(0.596 0.145 163.225)` green     | `oklch(0.696 0.17 162.48)` green       |
| `warning`     | `oklch(0.666 0.179 58.318)` amber      | `oklch(0.769 0.188 70.08)` amber       |
| `info`        | `oklch(0.546 0.245 262.881)` blue      | `oklch(0.623 0.214 259.815)` blue      |

- `primary` is near-black in light and near-white in dark: the default
  button and the old "W" tile.
- `secondary`, `muted` and `accent` are one grey. `accent` here is
  shadcn's hover and selected background, not a brand accent.
- Status colours (`success`, `warning`, `info`, `destructive`) and the
  five `chart-*` colours are the only hues in the UI.
