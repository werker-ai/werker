import adapter from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';
import { svelteDevtools } from '@sveltejs/vite-devtools-svelte';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, loadEnv } from 'vite-plus';
import { playwright } from 'vite-plus/test/browser-playwright';

// A new object per project: Vitest names the instance after the
// project it belongs to.
const browser = () => ({
	enabled: true,
	provider: playwright(),
	instances: [{ browser: 'chromium' as const, headless: true }],
});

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
	// Vite DevTools dock, dev server only; the Svelte panels are in it.
	devtools: { apply: 'serve' },
	plugins: [
		tailwindcss(),
		// Dev only: adds nothing to the build.
		svelteDevtools(),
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
					browser: browser(),
					include: ['src/**/*.svelte.test.ts'],
				},
			},
			// Checks on saved model output (`pnpm eval:rendering`). They need
			// a report from `pnpm eval:generation`, so `pnpm test` names the
			// client and server projects and leaves this one out.
			{
				extends: './vite.config.ts',
				test: {
					name: 'eval',
					browser: browser(),
					include: ['src/**/*.svelte.eval.ts'],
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
