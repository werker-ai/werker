import { defineConfig } from 'vite-plus';

export default defineConfig({
	test: {
		environment: 'node',
		expect: { requireAssertions: true },
		// The worker's tests are Node tests too; nothing else runs them.
		include: ['packages/**/*.test.ts', 'apps/worker/**/*.test.ts'],
	},
});
