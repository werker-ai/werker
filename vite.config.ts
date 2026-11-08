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
		ignorePatterns: generated,
		options: { typeAware: true, typeCheck: true },
	},
});
