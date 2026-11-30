import { svelte, vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite-plus';
import { marked_css } from './src/kit/marked-css.ts';
import { remote_source } from './src/kit/remote-source.ts';

const here = (path: string) =>
	fileURLToPath(new URL(path, import.meta.url));

/**
 * Replaces every `*.remote.ts` with stand-ins of the same names, which
 * ask the scene's handlers. Only the names and kinds are read, so the
 * server code is never loaded.
 */
const fake_remotes = (): Plugin => ({
	name: 'reels-fake-remotes',
	enforce: 'pre',
	load(id) {
		const [file = ''] = id.split('?');

		if (!file.endsWith('.remote.ts')) return;

		return remote_source(file, here('./src/kit/remote.ts'));
	},
});

/** After Tailwind has written the CSS, before Vite bundles it. */
const mark_states = (): Plugin => ({
	name: 'reels-mark-states',
	transform: (code, id) =>
		/\.css(\?|$)/.test(id) ? marked_css(code) : undefined,
});

/** `$app/navigation`, under the names SvelteKit exports. */
const navigation_names = {
	after_navigate: 'afterNavigate',
	before_navigate: 'beforeNavigate',
	on_navigate: 'onNavigate',
	invalidate_all: 'invalidateAll',
	preload_data: 'preloadData',
	preload_code: 'preloadCode',
	push_state: 'pushState',
	replace_state: 'replaceState',
	refresh_all: 'refreshAll',
};

const fake_navigation = (): Plugin => ({
	name: 'reels-fake-navigation',
	enforce: 'pre',
	resolveId: (id) =>
		id === '$app/navigation' ? '\0reels-navigation' : undefined,
	load(id) {
		if (id !== '\0reels-navigation') return;

		const names = Object.entries(navigation_names).map(
			([own, kit]) => `${own} as ${kit}`,
		);

		return `export { goto, invalidate, ${names.join(', ')} } from '${here('./src/kit/navigation.ts')}';`;
	},
});

export default defineConfig({
	// No hot reload: an edit to one scene would reload the recording of
	// another.
	server: {
		port: 5240,
		strictPort: true,
		hmr: false,
		fs: { allow: [here('../..')] },
	},
	optimizeDeps: {
		entries: ['index.html', '../web/src/lib/**/*.svelte'],
	},
	build: {
		rolldownOptions: {
			output: {
				codeSplitting: {
					// What most pages use comes as one file, not as dozens
					// of small ones.
					groups: [{ name: 'shared', minShareCount: 10 }],
				},
			},
		},
	},
	resolve: {
		dedupe: ['svelte'],
		alias: {
			'$app/state': here('./src/kit/state.svelte.ts'),
			'$app/env': here('./src/kit/env.ts'),
			'$app/paths': here('./src/kit/paths.ts'),
		},
	},
	plugins: [
		fake_remotes(),
		fake_navigation(),
		tailwindcss(),
		mark_states(),
		svelte({
			configFile: false,
			preprocess: vitePreprocess(),
			compilerOptions: { experimental: { async: true } },
		}),
	],
});
