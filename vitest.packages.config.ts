import { defineConfig } from 'vite-plus';

export default defineConfig({
	test: {
		environment: 'node',
		expect: { requireAssertions: true },
		include: ['packages/**/*.test.ts'],
	},
});
