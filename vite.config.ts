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
		jsPlugins: [
			{
				name: 'anti-slop',
				specifier: './tools/oxlint/anti-slop/index.ts',
			},
		],
		rules: {
			'oxc/no-accumulating-spread': 'error',
			...anti_slop('error'),
		},
		overrides: [
			{
				// Copied from upstream projects; see vendored_paths in
				// tools/checks/policy.ts.
				files: [
					'apps/web/src/lib/components/ui/**',
					'apps/web/src/lib/hooks/**',
					'apps/web/src/lib/highlighter.ts',
				],
				rules: anti_slop('off'),
			},
		],
	},
	// `pnpm test:packages`: the Node tests of the packages and the
	// worker. The web app's tests run from apps/web with its own config.
	test: {
		environment: 'node',
		expect: { requireAssertions: true },
		include: ['packages/**/*.test.ts', 'apps/worker/**/*.test.ts'],
	},
});
