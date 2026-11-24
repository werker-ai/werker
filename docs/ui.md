---
title: UI direction and factory UX gaps
aliases: [UI, look and feel, design, factory templates]
---

# UI direction and factory UX gaps

Werker's primary interaction is **describe the work, then work with
the running result**. Configuration supports that interaction; it is
not what people should have to assemble before they can start.

This records earlier UI decisions recovered with `omnirecall` and the
2026-11-16 review of the imported factory implementation. The factory
UI has not been accepted: working backend flows and passing component
tests do not establish that it fits the product.

The logo, its colours and the theme tokens are in
[logo and colours](brand.md).

## Established direction

### Put the work first, options second

The Copilot reference was about how complexity is tucked away, not a
request to copy its appearance. The existing `/new` page demonstrates
the intended hierarchy:

- One prominent description/composer, with a clear primary action.
- Sensible starting choices; model and tool details in compact
  optional controls rather than a stack of required fields.
- A searchable model picker, with the selected value visible.
- Starter ideas that help someone begin, rather than a setup
  checklist.
- The command palette can carry a description into `/new`.

The earlier discussion explicitly placed intelligence in the
interface: Werker determines the agent/workflow needed and opens the
running item. It did not establish an additional configuration or
approval wizard. This principle also applies to factory entry; the
exact integration with `/new` still needs design, not another invented
route or mode.

Manual editing remains useful. The distinction is between an optional
control for changing a decision and a mandatory form that makes the
user do Werker's definition work.

### Use the app's visual and interaction vocabulary

Read the existing screens as well as the primitive catalogue:

- `apps/web/src/lib/components/composer.svelte`: a description first,
  compact model/tool controls, Enter to submit and Shift+Enter for a
  newline, with focus returned after selecting a model.
- `apps/web/src/lib/components/model-picker.svelte`: searchable,
  provider-grouped model options and a selected-state indicator.
- `apps/web/src/lib/components/page-header.svelte` and the app layout:
  existing headings, actions, navigation and content spacing.
- `apps/web/src/lib/components/data-table/` and the agents/workflows
  lists: established list behaviour, row actions and empty states.
- `apps/web/src/lib/components/run/run-activity.svelte`: compact
  activity/attention information, with details available on demand.
- Run results, status badges and file components: the existing
  language for progress, waiting, errors and delivered work.

Use the current theme's CSS variables and semantic tokens. The user
explicitly asked for shared colour tokens, consistent charts and
aligned containers, not hard-coded colours. An early assistant's
suggestion of Copilot's exact green, flatness or sidebar layout was
not an approved replacement theme.

A shadcn card around every object does not, by itself, make a page
consistent. Match the existing information hierarchy, density and
interaction before choosing containers. Use the established responsive
patterns, labelled controls and keyboard behaviour; check narrow
layouts as well as desktop rather than relying on successful
compilation.

Component/form implementation guidance remains in
[the UI primitives skill](../.agents/skills/ui-primitives/SKILL.md).
Product copy stays in `apps/web/src/lib/messaging/`, one file per
area, re-exported by `apps/web/src/lib/messaging.ts`.

## Lists

Built 2026-11-24. Every table is
`apps/web/src/lib/components/data-table/`. It works in one of two
ways:

- **Paged by the database:** runs, files, agents, workflows and the
  audit log. The page asks for one page of rows (`ListQuery` in
  `packages/domain/src/lists.ts`: search words, chosen filter values,
  sort column, page, rows per page) and `read_list_page` in
  `packages/db/src/list-page.ts` searches, filters and sorts in SQL,
  so a search finds a row on any page. The page passes the result to
  the table as `remote`. Filter values and their counts come from the
  database, counted over the whole list.
- **Given every row:** factories, members, connections and the
  instance's audit events. The table searches, filters, sorts and
  pages the rows itself.

Both show the same controls once a list has more than 25 rows: rows
per page (25, 50, 100 or 200; 50 to start) and first, previous, next
and last page. The choice is not remembered between visits.

Limits that remain:

- An agent's or a workflow's own page lists its latest 20 runs.
- A paged search matches whole words typed anywhere in a row's text
  columns with `LIKE`; there is no full-text index, so it reads every
  row of the list.
- The agent pickers in the workflow builder and the factory form load
  the newest 200 agents (`list_agents`).

## Factory UX and template gaps

### What "templates" meant

The source video starts with an **empty factory**: a lead and member
agents that are templates, not specialists the user has already had to
configure. A member describes itself as having no lane, name or
mission. The team is subsequently specialised around the work, with
the lead as the main interface. Conversations/rooms organise work
involving the whole team or selected members.

The transferable idea is a starting structure that removes setup work.
It is not a requirement for a marketplace, a catalogue of elaborate
personas, a particular team size, or a literal copy of the video's UI.

### What the code actually provides

`packages/domain/src/factories.ts` defines two role presets:
`preset:lead` and `preset:member`. They contain a role, name and
generic instructions. `packages/db/src/factories.ts` instantiates
independent saved agents from those presets or clones existing saved
agents.

That is useful plumbing, but it is not the intended starter
experience:

- `create-factory.svelte` selects the two preset IDs but initialises
  each model and responsibility as blank. The user must fill them in.
- `packages/core/src/factories.ts` also requires a model and nonempty
  responsibilities for every member. This is a contract/defaults gap,
  not something solved solely by hiding the form fields.
- There is no conversational initial-specialisation flow that turns a
  factory brief into member roles/configuration. The lead's delegation
  tool is not a team-configuration tool.
- The factory description is stored as descriptive metadata; it is not
  currently used as an initial team-building brief by
  `create_factory`.

Therefore the accurate status is **role presets exist; usable
factory-template onboarding and conversational specialisation are
missing**. Do not report templates as finished just because two
options appear in a select menu.

### Where the imported screens diverged

The table records the imported UI reviewed on 2026-11-16, before the
factory detail and thread polish below. The creation/onboarding gaps
remain open.

| Imported implementation                                                                                                       | Mismatch                                                                                                                                                      |
| ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/factories` places the entire creation form below the list.                                                                  | Browsing factories also exposes a large setup surface.                                                                                                        |
| Creation asks for name/description and repeats template, model, responsibilities and shell/classify controls for each member. | Users assemble the team before they can describe work to its lead. Presets do not remove the required setup.                                                  |
| Factory model controls use ordinary select menus, dropping the existing picker's provider grouping and search.                | A parallel interaction for something the app already handles.                                                                                                 |
| The factory detail page leads with member/configuration cards, then threads and a required thread-subject form.               | Configuration and naming come before the conversation about work.                                                                                             |
| `message-composer.svelte` presents a full recipient field, textarea and submit button.                                        | It does not reuse the compact composer interaction; the route does default the recipient to the lead, so manual recipient selection is not actually required. |
| Member editing expands configuration in the main factory page.                                                                | Advanced controls compete with the working conversation rather than supporting it.                                                                            |

Relevant files are under `apps/web/src/lib/components/factory/` and
`apps/web/src/routes/(app)/factories/`. These findings come from the
current code and the user's UI feedback, not a new screenshot/browser
audit. The imported screens do reuse primitives and theme tokens; the
main failure is the interaction model, not the absence of shadcn.

### Factory detail and thread polish

The detail view now puts a first-message composer and conversations
before configuration. The first message supplies the thread title and
is sent to the lead; failed sends keep the created thread and message
idempotency key for retry. Team inspection and member editing live in
a secondary sheet. Threads use a compact recipient control, readable
agent Markdown and separate run/artifact links.

Factories expand in the app sidebar to show saved teams, with the
current factory selected on its detail and thread routes. Factory and
thread names replace IDs in breadcrumbs. This is presentation and
interaction polish, not conversational team specialisation or a new
factory-onboarding implementation.

### List and creation rework (2026-11-17)

`/factories` is now a table like the agents and workflows lists, with
a New factory button that opens a dialog. The dialog
(`apps/web/src/lib/components/factory/create-factory.svelte`) asks
only for a name and what the team works on. It resolves the rest:

- Members: the lead preset and one specialist preset. A Team control
  adds specialists or copies a saved agent instead.
- Name, instructions, responsibilities, model and tools: from the
  role's preset (below). A model picked in the dialog overrides the
  presets' models for the whole team.

Each member's name, instructions, responsibilities, model and tools
are edited afterwards in one form in the Team sheet. Not accepted by
the user yet.

### Role presets (2026-11-17)

`/factories/presets` edits what a new lead and a new specialist start
with, per tenant: name, instructions, responsibilities, model and
allowed tools. The built-in presets are in
`packages/domain/src/factories.ts`; a tenant's edited version is a row
in `factory_presets` (one per role), and Reset deletes it. Until a
preset is edited, its model is the first the tenant offers, a lead has
no tools and a specialist has every tool the tenant has. Editing a
preset changes factories created afterwards only; members are
independent copies. This replaces the earlier plan note that presets
need no table or management UI. Still missing: specialising the team
from the brief (the description is stored but no agent reads it), and
any integration with `/new`.

### Rooms (2026-11-17)

The room page lists who is in the room, shows who each message
addresses, and shows a member's turn under the message it answers
while it is working, waiting for an answer, or after it failed. The
composer's recipient control addresses one member, several, or
everyone. See [factory rooms](factory-rooms.md).

### Direction for the corrective design

The intended first-use path is a factory starter and a description of
its work, followed by the lead conversation. Team/configuration
details should be inspectable and editable without becoming
prerequisites for that conversation.

A starter needs to resolve enough configuration to begin: the lead's
coordination role, member starting instructions, an available model
and a meaningful tool configuration. An "unassigned" member can lack a
domain-specific mission without forcing the person to author its whole
configuration. Resolve defaults against the tenant's actual available
models/tools; do not invent a provider, silently grant capabilities or
merely remove server validation.

Specialising the initial team from the user's brief is distinct from
ongoing autonomous self-reconfiguration. The latter was deferred in
the original plan; that does not make mandatory per-member setup the
right first-use experience. The initial specialisation capability is
still missing and needs implementation design.

Questions still to settle when designing the correction:

- Where the factory starter fits in the existing description/command
  palette flow, without introducing a competing creation experience.
- How model/tool defaults are resolved and exposed as optional
  changes.
- How the first brief specialises and persists the team, and where the
  user can inspect or adjust that result.
- How thread creation/title and team inspection fit around the main
  conversation without adding another form before the first message.

These remaining onboarding questions describe the intended direction;
the detail and thread polish above does not implement them.

## Acceptance beyond backend tests

A later UX review should establish that a person can start from the
factory templates and describe work without writing every member's
instructions or selecting every member's model/tools. Opening a
factory should lead naturally to its conversations, with the lead
already the normal recipient. Specialist targeting and configuration
remain available as secondary controls.

Review beside `/new`, the existing model picker and the saved-work
lists, including keyboard and narrow-screen use. Check what the
templates save and what the defaults mean, not only that Create
submits successfully.

The runtime evals exercise delegation, Q&A, context retention and
results. They do not prove that the creation experience is
appropriate: the eval harness supplies the configuration
programmatically. Keep runtime, configuration and UX acceptance
separate in completion reports.

## Sources and provenance

Recovered from project sessions with `pnpx omnirecall`; original
screenshots were not re-rendered in this documentation pass. Earlier
assistant proposals are context, not independent user approval.

- **2026-11-09, session `899fc8173909`** (native Claude session
  `fb0c5ae8-7528-4ace-b76d-b04dab7833ae`): user clarified that the
  Copilot reference was not to be copied like for like, and asked
  about an empty space with complexity in options. The following
  proposal describes the input box and optional chips. Refs:
  `m2.899fc8173909.CIXlo98xhzF`, `m2.899fc8173909.l6fM6UkKrLr`.
- **Same session, 19:04:** the user asked whether the aesthetic was
  documented. The reply said only primitive/form guidance existed and
  proposed a UI document; it did not establish that one was written.
  Refs: `m2.899fc8173909.VYPCVjBdoYv`, `m2.899fc8173909.shmA8wvPyAj`.
- **2026-11-10, session `4c6740274585`**, titled
  `werker-project-health-assessment`: user placed intelligence in the
  description interface, choosing agent/workflow and opening the
  running item; svortie was a reference, not something to copy
  directly. Ref: `m2.4c6740274585.dL2D7yf_ZtB`.
- **2026-11-10, session `3f92aea57ab1`** (native Claude session
  `7347377d-2d7b-4ed5-8a25-daaa0c2c7d75`): user requested consistent
  chart alignment and CSS variable tokens rather than hard-coded
  colours. Ref: `m2.3f92aea57ab1.1RdsI86aX0D`.
- **Factory source:**
  [IndyDevDan's small-agent-team demonstration](https://www.youtube.com/watch?v=hYIymEMB9x4),
  08:08–08:21 for empty templates, 09:25 for the lead, and 09:47–11:51
  for rooms. The timestamped transcript and rework notes are in the
  sibling
  `../transcripts/fable-5-2-is-cracked-but-this-goes-beyond-the-model/`.
- **2026-11-16, current review:** the user rejected the
  configuration-heavy factory UI as inconsistent with the app and
  asked for documentation of that gap and the missing template
  experience.

To retrieve an archived message, for example:

```sh
pnpx omnirecall read m2.899fc8173909.l6fM6UkKrLr --context 1 --json
```
