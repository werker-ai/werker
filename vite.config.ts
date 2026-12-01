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

// Every rule in tools/oxlint/anti-slop, at one level.
const anti_slop = (level: 'error' | 'off') =>
	Object.fromEntries(
		[
			'no-array-filter-map',
			'no-reduce-accumulator-copy',
			'no-chained-type-assertions',
			'no-conditional-empty-object-spread',
			'no-known-value-widening',
			'no-object-parameters',
			'no-reflect-apply',
			'no-reflect-get',
			'no-runtime-typeof',
			'no-unknown-parameters',
			'no-unknown-returns',
			'no-unknown-type-aliases',
			'no-unsafe-dictionary-type',
			'no-widen-then-assert',
			'require-readable-spacing',
			'require-safety-comment-for-type-assertion',
		].map((rule) => [`anti-slop/${rule}`, level]),
	);

export default defineConfig({
	fmt: {
		useTabs: true,
		singleQuote: true,
		printWidth: 70,
		trailingComma: 'all',
		proseWrap: 'always',
		svelte: true,
		sortTailwindcss: {
			stylesheet: './packages/ui/src/theme.css',
		},
		ignorePatterns: [...generated, 'pnpm-lock.yaml'],
	},
	lint: {
		ignorePatterns: [
			...generated,
			...not_owned,
			// The type-aware linter cannot see exports from a Svelte
			// <script module>; svelte-check covers these files.
			'packages/ui/src/components/ui/**/index.ts',
		],
		options: { typeAware: true, typeCheck: true },
		jsPlugins: [
			{
				name: 'anti-slop',
				specifier: './tools/oxlint/anti-slop/index.ts',
			},
		],
		rules: {
			'oxc/no-accumulating-spread': 'error',
			...anti_slop('error'),
			// Length limits are in tools/checks/size.ts, which can hold
			// existing code to its current size; these two cannot.
			'max-depth': ['error', { max: 4 }],
			'max-params': ['error', { max: 6 }],
		},
		overrides: [
			{
				// Nested deeper than 4 inside functions already over the
				// length limit (tools/checks/size-baseline.json). Remove a
				// file from this list when its long function is split.
				files: [
					'apps/worker/src/eval/generation.ts',
					'tools/checks/boundaries.ts',
					'tools/checks/naming.ts',
				],
				rules: { 'max-depth': 'off' },
			},
			{
				// Copied from upstream projects; see vendored_paths in
				// tools/checks/policy.ts.
				files: [
					'packages/ui/src/components/ui/**',
					'packages/ui/src/hooks/**',
					'packages/ui/src/highlighter.ts',
				],
				rules: anti_slop('off'),
			},
		],
	},
	// `pnpm test:packages`: the Node tests of the packages and the
	// worker. The web app's tests run from apps/app with its own config.
	test: {
		environment: 'node',
		expect: { requireAssertions: true },
		include: [
			'packages/**/*.test.ts',
			'apps/cli/**/*.test.ts',
			'apps/worker/**/*.test.ts',
			'apps/reels/**/*.test.ts',
		],
		// packages/ui has browser tests, run from its own config.
		exclude: ['**/node_modules/**', 'packages/ui/**'],
	},
});
