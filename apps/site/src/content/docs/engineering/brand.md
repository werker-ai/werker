---
title: Logo and colours
description:
  'The Werker logo, its variations, and the colours and theme tokens
  the app and the site use.'
updated: 2026-12-02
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
  headings; the app's wordmark is set in its sans font (Inter).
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

`apps/app/src/lib/components/shell/app-sidebar.svelte`,
`apps/app/src/routes/sign-in/+page.svelte`,
`apps/site/src/lib/components/site-header.svelte`. The favicon is
`apps/app/static/favicon.svg`.

## Placement variants

`logo.svelte` takes `variant`; `default_variant` in that file sets
what the app uses. In use: `graphite`.

| Variant    | What it is                                                     |
| ---------- | -------------------------------------------------------------- |
| `graphite` | Light mark on a graphite tile, lime result node                |
| `lime`     | Graphite mark on a lime tile                                   |
| `ink`      | No tile, one ink; the result node turns lime in the dark theme |
| `ring`     | No tile, one ink; the result node is a ring                    |

## Theme colours

Tokens are in `packages/ui/src/theme.css` (`:root` for light, `.dark`
for dark). Light mode pairs paper (#f4f5ee) with forest ink (#19231f);
dark mode uses graphite (#101614) with the logo's citron for primary
actions. The sidebar follows the theme: sage (#e6eadd) in light mode,
near-black green (#101814) in dark.
