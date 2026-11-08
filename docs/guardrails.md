---
title: Executable boundary checks
---

# Executable boundary checks

`pnpm check:boundaries` runs the checker in `tools/checks/run.ts`. It
is also the first stage of `pnpm check`, so CI runs it.

## Enforced boundaries

- Domain cannot depend on or import other Werker workspaces.
- Rules can depend on and import domain, not other workspaces.
- Production domain and rules modules cannot import Node built-ins.
  Test files can use Node's test and assertion tools.
- Workspace imports must be declared by the importing workspace.
- Imports must match the target package's public exports.
- Relative imports cannot reach outside their workspace.
- Application workspaces cannot be imported as package APIs.
- Unknown `@werkerai/*` workspace imports are rejected.

These checks establish package responsibility and import direction.
They do not impose workflow graph semantics, runtime limits, or
provider policies.

## Implementation

The checker discovers source and package manifests from the
filesystem, including new untracked files. It ignores dependencies and
generated build output.

TypeScript's compiler API inspects imports, re-exports, import types,
literal dynamic imports, and literal `require` calls. The Svelte
compiler locates component script blocks before TypeScript parses
them. Comments and strings resembling imports are not treated as
imports.

Import checks are static. Computed module names and application
behaviour are not proven by these checks. They do not replace
TypeScript, Svelte checks, linting, or tests.

## Tests and commands

```sh
pnpm check:boundaries
pnpm test:boundaries
pnpm check
pnpm test:unit
```

Checker tests build temporary fixture repositories and verify both
allowed and rejected dependencies, private package imports,
cross-workspace relative imports, and Svelte import handling.

The root `tsconfig.json` also type-checks the checker itself.
