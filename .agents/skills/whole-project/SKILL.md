---
name: whole-project
# prettier-ignore
description: Use when writing, planning or assessing any Werker code, to care about the code and the project it goes into and not just chase the goal of the task.
---

# Care about the project as a whole

Care about the code you are writing, not just the goal of the task you
were given. The task is done when its goal is met and the code is
something you would want to maintain. Meeting the goal with code that
leaves the project worse is not done.

Chasing the goal looks like:

- taking the first approach that works without reading the code around
  it;
- a copy, a special case or a new dependency because it is quicker
  than extending what is there;
- changing a test, a limit or a check so that it passes, instead of
  fixing what it caught;
- patching the symptom where it shows, not the cause where it is;
- stopping when it works, with the mess left for whoever is next.

If the goal can only be met by making the code worse, stop and say so,
with what you would do instead.

On 2026-12-01 an agent assessing docs for the site recommended
bringing in another project's renderer before it had read the skills,
`apps/site/src/content/docs/engineering/ui.md` or the markdown code
Werker already has.

## Before recommending anything

1. Read `AGENTS.md`, list `.agents/skills/`, and read each skill whose
   description fits the work. This applies to an assessment too, not
   only to building.
2. Read the doc for the area (`docs/glossary.md`) and the issue for
   it.
3. Find what Werker already has that does part of the job, in every
   app and package (`.agents/skills/one-source/SKILL.md`). Compare it
   with what you would bring in, and say why if you bring it in
   anyway.
4. Agree the plan (`.agents/skills/plan-gate/SKILL.md`).

## While building

- **Fit, don't bolt on.** Another project is a reference for ideas.
  Use Werker's primitives, theme, motion and wording
  (`apps/site/src/content/docs/engineering/ui.md`,
  `.agents/skills/ui-primitives/SKILL.md`,
  `.agents/skills/ui-motion/SKILL.md`).
- **Put it where it belongs**, in the package that owns it, even when
  another place is quicker.
- **Replace, don't sit beside.** If it supersedes something, remove
  that or name it in the plan as staying.
- **Follow it to the edges.** Find what lists or describes the thing
  you changed (navigation, sitemap, `llms.txt`, maps, docs, tests, CI)
  and update it. Which docs: `.agents/skills/docs/SKILL.md`.

Caring about the whole is not a licence to widen the task: a problem
outside the agreed scope is reported, not fixed on the way past.

## Before reporting done

- Read the diff as the person who maintains it next. Remove what is
  not needed.
- Run the checks, and for UI look at it in Chrome
  (`.agents/skills/chrome-check/SKILL.md`), at phone width and by
  keyboard as well.
- After a large feature, look for drift
  (`.agents/skills/drift-audit/SKILL.md`).
- Say what was not done or not checked.
