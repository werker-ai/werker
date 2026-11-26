---
title: Public site
aliases:
  [site, landing page, blog, marketing site, apps/site, llms.txt, SEO]
---

# Public site

The landing page, the pages about Werker and the blog are a separate
app, `apps/site`, built 2026-11-26. It is planned at `werker.cloud`,
with the app (`apps/web`) at `app.werker.cloud`. Neither is deployed.

## Why two apps

- The site is static files: no server, database or sign-in. Its policy
  in `tools/checks/policy.ts` allows only `@werkerai/ui`.
- A change to a page or post does not rebuild or redeploy the app.
- The app's session cookie belongs to `app.werker.cloud` and is not
  sent to the site.
- A self-hosted install gets the app only. Its `/` redirects to the
  dashboard or to sign-in (`apps/web/src/routes/+server.ts`).

## What is shared: `packages/ui`

The theme tokens, the logo and the shadcn-svelte primitives moved from
`apps/web/src/lib` to [`packages/ui`](../packages/ui/README.md). Each
app compiles them from source in its own build, so a change there
reaches an app only when that app is built again. A change that breaks
the package fails `pnpm check` or `pnpm build` for both apps before
either is deployed.

## How the site is built

- SvelteKit with `@sveltejs/adapter-static`; every route is
  prerendered (`apps/site/src/routes/+layout.ts`). `pnpm build` writes
  `apps/site/build/`.
- `pnpm dev:site` serves it on port 5232.
- Pages and posts are markdown in `apps/site/src/content/pages/` and
  `apps/site/src/content/blog/`, compiled by mdsvex 1.0.1 (a Vite
  plugin). Code fences are highlighted with twinkleplop at build time;
  the colours are `@twinkleplop/theme-github`, imported by the theme.
- Frontmatter is checked at build (`apps/site/src/lib/content.ts`):
  `title`, `description` (200 characters at most), `updated`, and
  `published` for a post. A missing or bad field fails the build.
- The order of pages, in menus and in `llms.txt`, is `page_order` in
  the same file. Short menu names are in
  `apps/site/src/lib/messaging/chrome.ts`.

### Adding a page or a post

1. Add `apps/site/src/content/pages/<slug>.md` or
   `apps/site/src/content/blog/<slug>.md` with the frontmatter above.
2. For a page, add its slug to `page_order`.
3. Outside code spans and fences, do not write `{`, `}`, `<` or `>`:
   mdsvex reads them as Svelte. A value containing `: ` in the
   frontmatter must be quoted.

## What is written for programs

Each is built from the same lists as the pages
(`apps/site/src/lib/server/machine-files.ts`).

| Address           | What it is                                                    |
| ----------------- | ------------------------------------------------------------- |
| `/<slug>.md`      | The page as markdown, with its title and address on top       |
| `/blog/<slug>.md` | The post as markdown                                          |
| `/llms.txt`       | An index: what Werker is, then a link to each page's markdown |
| `/llms-full.txt`  | Every page and post in one markdown file                      |
| `/sitemap.xml`    | Every page and post with the date it was updated              |
| `/robots.txt`     | Allows every crawler and names the sitemap                    |
| `/blog/rss.xml`   | The blog as RSS 2.0                                           |

### Head tags and share cards

- Head tags come from [svead](https://github.com/spences10/svead)
  0.2.0, in one component (`apps/site/src/lib/components/seo.svelte`):
  the title, description, canonical link, Open Graph and Twitter tags.
  The same component adds a link to the page's markdown.
- JSON-LD is written by svead's `SchemaOrg` from typed nodes
  (`apps/site/src/lib/structured-data.ts`): `WebSite` and
  `SoftwareApplication` on `/`, `TechArticle` on a page, `BlogPosting`
  on a post, and `FAQPage` on `/faq`, read from its `##` headings
  (`apps/site/src/lib/server/faq.ts`).
- Every page and post has its own share card, a 1200 by 630 PNG at
  `/api/og-image/<slug>.png` (`blog-<slug>` for a post, `site` for
  `/`). Nothing is drawn by hand: the card is an SVG built from the
  page's title and description and rendered with Resvg (WASM) while
  the site is built (`apps/site/src/lib/og/cards.ts`,
  `apps/site/src/lib/server/og/render.ts`). A new page gets a card by
  existing.
- The cards are set in Inter, from two TTF files in
  `apps/site/src/lib/server/og/fonts/` (SIL Open Font License,
  `OFL.txt` beside them). Resvg cannot read the WOFF2 the site itself
  uses, so the cards are not in Space Grotesk.

## Pages

| Page             | Answers                                      | Drafted from                                                     |
| ---------------- | -------------------------------------------- | ---------------------------------------------------------------- |
| `/`              | What Werker is                               | The landing page that was `/` in `apps/web`                      |
| `/how-it-works`  | Describe, generate, run, result; factories   | [agents, workflows and factories](agents-workflows-factories.md) |
| `/connections`   | Providers, services, credentials, tools      | [integrations](integrations.md), [capabilities](capabilities.md) |
| `/self-hosting`  | Requirements, the install, what is not ready | [self-hosting](self-hosting.md)                                  |
| `/security`      | Sandboxes, network, keys, tenants            | [sandboxes](sandboxes.md), [tenancy](tenancy-and-access.md)      |
| `/architecture`  | Processes, Postgres, packages, known limits  | [architecture](architecture.md)                                  |
| `/observability` | Usage, traces, costs, audit log, scores      | [observability](observability.md), [scores](scores.md)           |
| `/pricing`       | The three offerings; no prices               | [hosting plan](hosting-plan.md)                                  |
| `/status`        | Each built thing and how far it was tested   | [status](status.md)                                              |
| `/fit`           | Who it suits today and who should wait       | [status](status.md)                                              |
| `/faq`           | Short answers                                | The pages above                                                  |

The pages restate these docs for an outside reader. Nothing keeps them
in step: when a doc's facts change, change the page and its `updated`
date.

## Visitor analytics

The site's page views are recorded by the app and shown in Admin →
Analytics with the app's own
([visitor analytics](observability.md#visitor-analytics)). Set
`WERKER_SITE_ORIGIN=https://werker.cloud` on the app. The site posts
to `app_url` in `apps/site/src/lib/site.ts`; it does not post in
development.

## Not done

- Deployment: nothing serves `apps/site/build/` yet. The web server
  must answer `/pricing` with `pricing.html`, and serve `.md` files as
  `text/markdown`.
- A link to the source: the repository is not public.
- A theme switch: the site follows the system setting.
- The content pages were drafted from the docs on 2026-11-26 and have
  not been reviewed by the project's owner.
- The landing page names the offerings "Hosted white-label" and
  "Cloud"; `/pricing` and the [hosting plan](hosting-plan.md) call
  them "Hosted, your keys" and "Hosted, everything included", and say
  branding and a custom domain are not decided.

## Before the repository is public

`docs/` is planned to be published with the code. An audit on
2026-11-26 found no secrets. It sorted the documents as follows.

### Move out of the repository

| Document                                    | Why                                                                                                        |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| [factory teams plan](factory-teams-plan.md) | A handoff brief: a machine name, a username, home directory paths and session names (lines 187 to 232)     |
| [hosting plan](hosting-plan.md)             | Pricing strategy: markup and credits (lines 50 and 76 to 95). `/pricing` on the site is the public version |
| [UI direction](ui.md), in part              | Session IDs, other projects' names and review notes (lines 523 to 561); the design rules can stay          |

### Edit first

| Document                                                         | What to change                                                                     |
| ---------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| [status](status.md)                                              | Approval and review notes (lines 14 to 33); another project's name (line 151)      |
| [observability](observability.md)                                | Another project's name and paths (lines 507 to 565); links to `../transcripts/`    |
| [integrations](integrations.md)                                  | Another project as a reference (lines 16, 154, 262 to 281); a home path (line 217) |
| [agents, workflows and factories](agents-workflows-factories.md) | The link to the factory teams plan and its approval date (line 286)                |
| [spike: first runs](spike-first-run.md)                          | A throwaway walkthrough, superseded by the README; remove or rewrite               |
| [index](index.md)                                                | Links to whatever is moved out                                                     |
| `README.md`                                                      | "An install script" is listed as not built, but `deploy/install.sh` exists         |
| `AGENTS.md`                                                      | "Code from earlier projects" (line 55)                                             |

Lists of what has not been run, in [sandboxes](sandboxes.md),
[scores](scores.md), [definition versions](definition-versions.md),
[generation check](generation-check.md) and
[self-hosting](self-hosting.md), are accurate and can stay; the site's
`/status` page says the same things.

### Keep as they are

[brand](brand.md), [capabilities](capabilities.md),
[database and events](database-and-events.md),
[factory rooms](factory-rooms.md), [guardrails](guardrails.md),
[maps](maps.md), [registry](registry.md),
[tenancy and access](tenancy-and-access.md) and the package READMEs.

Line numbers are from 2026-11-26 and will drift.
