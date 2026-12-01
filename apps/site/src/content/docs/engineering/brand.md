---
title: Logo and colours
description:
  'The Werker logo, its variations, and the colours and theme tokens
  the app and the site use.'
updated: 2026-11-26
aliases: [brand, logo, mark, wordmark, favicon, colours, theme tokens]
---

# Logo and colours

## The mark

A W drawn as five nodes joined by four handoffs. The last node is the
result and is the only one that takes the accent colour.

- Geometry, in a 48 by 48 box: nodes at (6,12), (16,36), (24,18),
  (32,36) and (42,12); node radius 5.5; line width 4.5 with round
  joins and caps. Source: `packages/ui/src/components/logo.svelte`.
- Wordmark: "werker", lowercase, weight 600, -5% tracking. The logo
  sheet specifies Space Grotesk. Only the public site (`apps/site`)
  loads it, as the `font-display` token, for its wordmark and
  headings; everywhere else the wordmark is set in the app's own sans
  font.
- On a light ground the mark is one ink with no accent node (the logo
  sheet's rule), unless it sits on a graphite tile.

## Logo colours

Tokens in `packages/ui/src/theme.css`, used only by the logo:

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

Tokens are in `packages/ui/src/theme.css` (`:root` for light, `.dark`
for dark). Light mode pairs paper (#f4f5ee) with forest ink (#19231f);
dark mode uses graphite (#101614) with the logo's citron for primary
actions. The sidebar follows the theme: sage (#e6eadd) in light mode,
near-black green (#101814) in dark. The page content sits in a rounded
panel framed by the sidebar colour. Status and chart colours keep
their existing meanings.
