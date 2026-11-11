# Vendored anti-slop Oxlint plugin

Source: [dmmulroy/anti-slop](https://github.com/dmmulroy/anti-slop),
commit `13909c9e07590f5a85d93c62712259fe14a883f7`, copied on
2026-11-11 from `skills/install-anti-slop/assets/anti-slop/`
(identical to upstream `src/` without the `*.test.ts` files).

Installed paths:

- `tools/oxlint/anti-slop/index.ts`: generic plugin, registered in
  `vite.config.ts` under `lint.jsPlugins` with all 18 rules at
  `error`, plus native `oxc/no-accumulating-spread`.
- `tools/oxlint/anti-slop/effect/`: Effect plugin, copied but not
  registered; no workspace depends on `effect`.
- `tools/oxlint/anti-slop/vendor/eslint-stylistic/`: has its own
  `LICENSE` and `UPSTREAM.md`.

Dependency: `@oxlint/plugins` 1.91.0, the Oxlint version `vite-plus`
1.5.0 pins (`pnpm-workspace.yaml` catalog).

Deviations from upstream: formatting only. The files are formatted
with this repository's `vp fmt` settings (single quotes, 70 columns,
sorted imports) so format on save works in them. Run `vp fmt` on a
fresh upstream copy before diffing.
