import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vite-plus';
import { playwright } from 'vite-plus/test/browser-playwright';

// Only tests run from here: the apps compile these components
// themselves, from source.
export default defineConfig({
	plugins: [svelte()],
	test: {
		expect: { requireAssertions: true },
		browser: {
			enabled: true,
			provider: playwright(),
			instances: [{ browser: 'chromium', headless: true }],
		},
		include: ['src/**/*.svelte.test.ts'],
	},
});
