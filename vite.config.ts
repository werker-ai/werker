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
			// The type-aware linter cannot see exports from a Svelte
			// <script module>; svelte-check covers these files.
			'apps/web/src/lib/components/ui/**/index.ts',
		],
		options: { typeAware: true, typeCheck: true },
	},
});
