---
title: Examples
description:
  Prompts to paste into Werker and change, for single agents,
  workflows of several steps and factories.
updated: 2026-12-01
aliases: [prompts, example prompts, what to make, recipes]
---

# Examples

Prompts to paste into **New** (`/new`). Werker works out the agents,
steps and schedule from the text. It may ask a round of questions and
shows a brief to approve before it starts
([how](agents-and-workflows.md#questions-and-the-brief)). Change the
names, times and links to your own.

`/work` is the project: files saved there are kept for the next run
([projects](projects.md)). An agent that keeps files needs a sandbox
(Admin → Sandboxes). One that reads the web needs a sandbox network
that allows the sites, or a connected service that fetches or searches
pages ([connections](connections.md)).

## If Werker asks questions

Answer in the boxes, then press **Continue**. Two that come up:

- **Which project or repository do you mean?** Give the full link:

  ```text
  https://github.com/earendil-works/pi
  ```

- **Which repository should hold the file?** When the file is only for
  the agent's own later runs, it needs no Git repository:

  ```text
  No Git repository. Keep the list in /work/reported.json, this agent's own Werker project, which is saved between runs.
  ```

**Just do it now** sends the answers as they are picked and starts,
with no brief to approve.

## Agents

One agent doing one job. A prompt that says when it repeats ("every
day at 8:00") also makes a schedule.

### Release watcher

Needs: sandbox, web.

```text
Every day at 8:00, report what is new since the last run in these
projects:
- Svelte: sveltejs/svelte, tags starting svelte@
- Vite: vitejs/vite, tags starting v followed by a number
- Pi: earendil-works/pi, tags starting v followed by a number

Files in /work are this agent's own project and are kept between runs.
/work/reported.json has one key per project (svelte, vite, pi) holding
the last version reported, and nothing else. If it is missing, report
only the latest release of each and create it.

With Node.js in the sandbox, get
https://api.github.com/repos/OWNER/REPO/releases?per_page=50 for each.
Keep matching tags that are not drafts or pre-releases and are newer
than the recorded version. Print each one's tag, date, link and full
notes, and read them. Do not use a search service, and do not write the
report from a script template. If a request fails, say so, keep that
project's record and continue.

Write the report as markdown:
- a title with today's date, then one sentence naming the single most
  important change
- a table with one row per release: project, previous version, new
  version, release date
- a section per project with a heading for every release, newest first.
  Under each, its changes as Breaking changes, Deprecations, Features
  and Fixes, and a link. One change per bullet, at most 20 words, at
  most 5 bullets per group, then "and N more". Breaking changes lists
  only what the notes call breaking
- Worth acting on: at most three specific actions, each naming the
  change behind it
Leave out empty groups and projects with nothing new. If nothing is new
and all were checked, write only: No new releases.

Before finishing, check that every new release has its own heading and
every previous version is filled in. Save the report as
/work/reports/YYYY-MM-DD.md, update /work/reported.json, and show the
report as the result with both files. Do not ask questions.
```

### Site checker

Needs: sandbox, web.

```text
Every day at 7:00, check every page in https://example.com/sitemap.xml.
Report broken links, pages with a missing title or description, and
pages that took more than 2 seconds to load. Add one row per page to
/work/history.csv.
```

### Model price watcher

Needs: sandbox, web.

```text
Every Monday at 9:00, collect the input and output prices of the models
on the OpenAI, Anthropic and Google pricing pages. Save them as
/work/prices.csv, compare them with last week's prices and
show what changed as a table and a chart.
```

### Docs checker

Needs: sandbox with Git, web.

```text
Every Friday at 16:00, clone https://github.com/OWNER/REPO and check its
README and docs folder. List every file path, command and link they
mention that no longer exists, with the file and line.
```

## Workflows

Ordered steps, each done by one agent.

### Topic brief

Needs: sandbox, web, a search service.

```text
Every Monday at 8:00, in separate steps: search for last week's news
about TOPIC, remove anything already covered in earlier briefs in
/work/briefs, then write a one-page brief with a link for every claim
and save it in /work/briefs.
```

### Weekly changelog

Needs: sandbox with Git, web.

```text
Every Friday at 15:00, in separate steps: collect the commits to main
of https://github.com/OWNER/REPO from the last 7 days, group them into
features, fixes and other, then write a changelog a user would
understand and save it as markdown in /work.
```

### Issue triage

Needs: a GitHub connection, or web for a public repository.

```text
Every weekday at 9:00, in separate steps: list the open issues of
OWNER/REPO that have no label, then for each suggest a label, a
priority and any likely duplicate, with the reason. Report them as one
table. Do not change anything on GitHub.
```

To give each issue its own job, open the saved workflow and switch on
"Run once per item the step before lists"
([workflow steps](agents-and-workflows.md#workflow-steps)).

### Dependency update review

Needs: a GitHub connection, or web for a public repository.

```text
Every weekday at 10:00, in separate steps: list the open dependency
update pull requests of OWNER/REPO, read the changelog of each update
and the state of its checks, then report which look safe to merge,
which need a person and why. Do not change anything on GitHub.
```

## Factories

A saved team with a lead. Message the lead in a room and it hands work
to the members ([factories](factories.md)). A factory works when it is
messaged; it does not run on a schedule.

### Small web app team

Needs: sandbox.

```text
Make a factory that builds small web apps. A lead who plans the work, a
builder, a tester who runs the app before it is called done, and a
reviewer who checks accessibility and simplicity.
```

### Blog desk

Needs: sandbox, web, a search service.

```text
Make a factory that writes blog posts. A lead who agrees the outline, a
researcher who finds sources, a writer, and a fact checker who links a
source to every claim before a post is finished.
```

### Data desk

Needs: sandbox with Python and pandas ([images](sandboxes.md#images)).

```text
Make a factory that answers questions about CSV files. A lead, an
analyst who works with pandas, one who makes the charts, and a sceptic
who recalculates every number before it is reported.
```
