import { defineConfig } from 'vite-plus';

const generated = [
	'**/node_modules/**',
	'**/.svelte-kit/**',
	'**/build/**',
	'**/dist/**',
	'**/coverage/**',
	'**/test-results/**',
	'**/playwright-report/**',
	'.wiki0/**',
	'data/**',
];

// Installed agent tooling and the vendored lint plugin are not
// application source, so they are not linted. They are still
// formatted, so format on save works in them.
const not_owned = [
	'.agents/**',
	'.claude/**',
	'tools/oxlint/anti-slop/**',
];

export default defineConfig({
	fmt: {
		useTabs: true,
		singleQuote: true,
		printWidth: 70,
		trailingComma: 'all',
		proseWrap: 'always',
		svelte: true,
		sortTailwindcss: {
			stylesheet: './apps/web/src/routes/layout.css',
		},
		ignorePatterns: [...generated, 'pnpm-lock.yaml'],
	},
	lint: {
		ignorePatterns: [
			...generated,
			...not_owned,
			// The type-aware linter cannot see exports from a Svelte
			// <script module>; svelte-check covers these files.
			'apps/web/src/lib/components/ui/**/index.ts',
		],
		options: { typeAware: true, typeCheck: true },
		// Vendored from github.com/dmmulroy/anti-slop; see
		// tools/oxlint/anti-slop/UPSTREAM.md.
		jsPlugins: [
			{
				name: 'anti-slop',
				specifier: './tools/oxlint/anti-slop/index.ts',
			},
		],
		rules: {
			'oxc/no-accumulating-spread': 'error',
			'anti-slop/no-array-filter-map': 'error',
			'anti-slop/no-reduce-accumulator-copy': 'error',
			'anti-slop/no-chained-type-assertions': 'error',
			'anti-slop/no-conditional-empty-object-spread': 'error',
			'anti-slop/no-known-value-widening': 'error',
			'anti-slop/no-module-mocking': 'error',
			'anti-slop/no-object-parameters': 'error',
			'anti-slop/no-reflect-apply': 'error',
			'anti-slop/no-reflect-get': 'error',
			'anti-slop/no-runtime-typeof': 'error',
			'anti-slop/no-shape-in-symbol-names': 'error',
			'anti-slop/no-unknown-parameters': 'error',
			'anti-slop/no-unknown-returns': 'error',
			'anti-slop/no-unknown-type-aliases': 'error',
			'anti-slop/no-unsafe-dictionary-type': 'error',
			'anti-slop/no-widen-then-assert': 'error',
			'anti-slop/require-readable-spacing': 'error',
			'anti-slop/require-safety-comment-for-type-assertion': 'error',
		},
	},
});
