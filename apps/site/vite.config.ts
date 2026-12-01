import { fileURLToPath } from 'node:url';
import adapter from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';
import { svelteDevtools } from '@sveltejs/vite-devtools-svelte';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import tailwindcss from '@tailwindcss/vite';
import { mdsvex } from 'mdsvex';
import { defineConfig } from 'vite-plus';
import { playwright } from 'vite-plus/test/browser-playwright';
import { doc_href } from './src/lib/docs/links.ts';
import { site } from './src/lib/site.ts';

const docs_folder = fileURLToPath(
	new URL('./src/content/docs/', import.meta.url),
);

export default defineConfig(({ command }) => ({
	// A fixed port so the site can run beside the web app (5230).
	server: {
		port: 5232,
		strictPort: true,
	},
	preview: {
		port: 5232,
		strictPort: true,
	},
	// Vite DevTools dock, dev server only; the Svelte panels are in it.
	devtools: { apply: 'serve' },
	plugins: [
		tailwindcss(),
		// Dev only: adds nothing to the build.
		svelteDevtools(),
		// Pages and posts are markdown in src/content, compiled to Svelte
		// components. Code fences are highlighted with twinkleplop at
		// build time; the colours come from the theme in packages/ui.
		mdsvex({
			extensions: ['.md'],
			heading_ids: true,
			components: ['#lib/markdown-components.ts'],
			// The docs link to each other as files in the repository.
			rewrite: (url, { filename }) =>
				filename?.startsWith(docs_folder)
					? doc_href(
							url,
							filename.slice(docs_folder.length, -'.md'.length),
						)
					: undefined,
		}),
		sveltekit({
			// Every page is prerendered; the server only runs the waiting
			// list's remote functions. No database or sign-in.
			adapter: adapter(),
			preprocess: vitePreprocess(),
			experimental: { remoteFunctions: true },
			env: { dir: '../..' },
			// Where forms may be sent from: the site itself.
			paths: {
				origin:
					process.env.ORIGIN ||
					(command === 'build' ? site.url : undefined),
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
