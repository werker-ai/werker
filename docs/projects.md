---
title: Projects
aliases: [project, filesystem, files between runs, project store]
---

# Projects

Built 2026-11-27 at spike quality. A project is the folder of files a
workflow, agent or factory keeps between runs. A run starts with its
project's files in `/work` and saves `/work` back when a step
finishes. Every file Werker keeps is a file of a project: the files a
step names in its result are recorded as files of the version that
step saved (`step_files`), not copied.

How far it has been run is under [Tested](#tested).

## Which project a run uses

`run_owner` in `packages/db/src/projects.ts` decides, in this order:

| The run is                   | Its project belongs to |
| ---------------------------- | ---------------------- |
| a factory member's turn      | the factory            |
| a run of a saved workflow    | the workflow           |
| a run of a saved agent       | the agent              |
| anything else with a sandbox | the run itself         |

Each workflow, agent and factory has at most one project
(`projects.workflow_id`, `agent_id`, `factory_id`), made the first
time one of its runs saves and named after it. A run from `/new` saves
an agent or workflow first, so it uses that one. A schedule runs a
saved workflow or agent and so carries on in that project. A run that
belongs to none of them has a project of its own (`projects.run_id`),
named after what it was asked.

## How files move

A sandbox needs `tar`, not Git. Git is used only on the worker.

- **In:** before a sandbox's first command, the project's newest
  version is packed (`git archive`), written into the sandbox and
  unpacked into `/work` (`project_sandbox` in
  `packages/runtime/src/project.ts`). The version is recorded in
  `/work/.werker/version`, so a sandbox picked up again after a worker
  restart is not loaded twice.
- **Out:** when a step finishes done, `/work` is packed with `tar`,
  read out, unpacked on the worker and committed
  (`save_project_version` in
  `packages/connections/src/projects/store.ts`). The commit message is
  the step's name and summary.
- **Left out:** the folders in `project_excluded_folders`
  (`packages/domain/src/projects.ts`: `node_modules`, `.venv`,
  `__pycache__` and the like), and whatever the project's own
  `.gitignore` names.
- **Moving bytes:** `write_sandbox_file` and `read_sandbox_file`
  (`packages/connections/src/sandbox/transfer.ts`) use only the
  sandbox's shell, in pieces, so they work on every adapter. Measured
  on Daytona: 5 MB in took 17 s, 50 MB out took 14 s.
- **Limit:** a packed project is at most 200 MB (`max_project_bytes`).
- **A step is told:** `project_note`, added to what a step is told
  about its sandbox.

## Files a step names

`finish_step` takes paths under `/work` to show with the result. When
the step finishes, `/work` is saved first; each named path must then
be a file of that version, or the step is told which is not (missing,
outside `/work`, or in a folder that is not saved) and can report
again (`step_files` in `packages/runtime/src/files.ts`). A row in
`step_files` holds the path, name, type and size, with the project and
version that hold the content. `/runs/<id>/files/<file id>` reads the
content from the project (`get_run_file` in
`packages/core/src/run-reads.ts`), up to 50 MB. There is no limit on
how many files a step names.

## Where projects are kept

One bare Git repository for each project, at
`<projects folder>/<tenant id>/<project id>.git`. Postgres holds which
projects exist (`projects`) and which run saved which version
(`project_saves`); the files are not in the database.

- **Development:** `data/projects/` in the repository, beside
  `data/runs/`.
- **Self-host install:** the `projects` volume in
  `deploy/compose.yaml`, mounted read-write in the worker and
  read-only in the web app. The image has Git.
- **Setting:** `WERKER_PROJECTS_DIR` for the worker and the web app.
  Both must see the same folder.
- **Backups:** a database backup does not include projects. The
  projects folder has to be backed up too.

## Two runs at once

A save records the version it was built on. When another run saved
meanwhile:

- the two versions are joined if they changed different lines
  (`merge_project_versions`);
- if they changed the same lines, the project is left as it was, the
  run's files are kept under `refs/runs/<run id>` in the repository,
  and the run's activity says so.

Nothing in the web app shows or recovers such a kept version yet.

## In the web app

`/files`, named Projects in the navigation, lists projects. A row
opens a drawer (`/files?project=<id>`) with the project's folders, a
file shown as text, a version picker and Download zip
(`apps/web/src/lib/components/project/`). Reading needs `view:run`.

## Not built

- Several projects for one factory, or choosing a project when
  starting a run. A factory has one.
- Starting a sandbox from a project on its own, to run or preview what
  is in it.
- Renaming or deleting a project, and restoring an older version.
- A project named after the work: a run from `/new` that reuses a
  saved agent saves into that agent's project, under the agent's name.
- Saving when a step fails or a run is stopped: only a step that
  finishes done saves.
- Faster transfer for an adapter that has its own upload (Docker with
  gVisor can pipe bytes through `docker exec`).
- An audit event for a save; the run's activity records it.
- Tests against a database for `packages/db/src/projects.ts`.

## Tested

- 2026-11-27, before step files pointed into projects: two runs of one
  agent on a real model on Docker Cloud Sandboxes. The first made the
  project (4 files); the second loaded it into a new sandbox, changed
  it and saved a second version.
- Not run on Docker with gVisor or Daytona through a worker.
- The `/files` page has not been opened in a browser.
- Not reviewed by the user.

## Tests

- `packages/connections/src/projects/store.test.ts`: versions, deleted
  files, ignored files, joining two runs' versions, zip and tar
  packing, links, refused names.
- `packages/connections/src/sandbox/transfer.test.ts`: files larger
  than one piece, in and out.
- `apps/web/src/lib/project/tree.test.ts`: paths as folders.
- `packages/runtime/src/files.test.ts`: named files as files of a
  version, and the ones refused.
- `pnpm db:rls-check`: tenant isolation of `projects` and
  `project_saves`.
