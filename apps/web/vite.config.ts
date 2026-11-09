import adapter from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, loadEnv } from 'vite-plus';
import { playwright } from 'vite-plus/test/browser-playwright';

export default defineConfig(({ mode }) => ({
	// A fixed port so Werker can run alongside other local projects.
	server: {
		port: 5230,
		strictPort: true,
	},
	preview: {
		port: 5230,
		strictPort: true,
	},
	plugins: [
		tailwindcss(),
		sveltekit({
			adapter: adapter(),
			preprocess: vitePreprocess(),
			// Remote functions (*.remote.ts) and await in components.
			compilerOptions: { experimental: { async: true } },
			experimental: { remoteFunctions: true },
			env: { dir: '../..' },
			paths: {
				origin:
					process.env.ORIGIN ||
					loadEnv(mode, '../..', 'ORIGIN').ORIGIN ||
					undefined,
			},
		}),
	],
	test: {
		expect: { requireAssertions: true },
		projects: [
			{
				extends: './vite.config.ts',
				test: {
					name: 'client',
					browser: {
						enabled: true,
						provider: playwright(),
						instances: [{ browser: 'chromium', headless: true }],
					},
					include: ['src/**/*.svelte.test.ts'],
				},
			},
			{
				extends: './vite.config.ts',
				test: {
					name: 'server',
					environment: 'node',
					include: ['src/**/*.test.ts'],
					exclude: ['src/**/*.svelte.test.ts'],
				},
			},
		],
	},
}));
