import '@fontsource-variable/space-grotesk';
import { pages, type Shown } from '@werkerai/app/reels';
import { mount } from 'svelte';
import { install_clock } from '../kit/clock.ts';
import { install_events } from '../kit/events.ts';
import { set_handlers } from '../kit/handlers.ts';
import { goto, set_find, type Arrival } from '../kit/navigation.ts';
import { page } from '../kit/state.svelte.ts';
import { base_data, base_handlers } from './defaults.ts';
import { Director } from './director.svelte.ts';
import { keep_to_itself } from './quiet.ts';
import './reel.css';
import Stage from './stage.svelte';
import type { Scene } from './types.ts';

const scenes = import.meta.glob<{ scene: Scene }>(
	'../scenes/*/scene.svelte.ts',
);

const routes = Object.entries(pages)
	.map(([file, load]) => {
		const id = file
			.replace('./routes/(app)', '')
			.replace('/+page.svelte', '');

		const names: string[] = [];

		const pattern = id.replace(/\[(\w+)\]/g, (_, name) => {
			names.push(name);

			return '([^/]+)';
		});

		return { id, load, names, pattern: new RegExp(`^${pattern}$`) };
	})
	// A fixed path before one with parameters.
	.sort((a, b) => a.names.length - b.names.length);

async function start() {
	const query = new URLSearchParams(location.search);
	const name = query.get('scene') ?? 'smoke';
	document.documentElement.classList.toggle(
		'dark',
		query.get('theme') === 'dark',
	);

	const load = scenes[`../scenes/${name}/scene.svelte.ts`];

	if (!load) throw new Error(`[reel] no scene ${name}`);
	install_clock();
	install_events();
	keep_to_itself();
	const { scene } = await load();
	set_handlers({ ...base_handlers, ...scene.handlers });

	const director = new Director();

	const shown = $state<{ current: Shown | undefined }>({
		current: undefined,
	});

	const find = async (path: string): Promise<Arrival> => {
		const url = new URL(path, location.origin);
		const route = routes.find((r) => r.pattern.test(url.pathname));

		if (!route) throw new Error(`[reel] no page ${path}`);
		const match = route.pattern.exec(url.pathname);
		const component = (await route.load()).default;

		const place = {
			url,
			params: Object.fromEntries(
				route.names.map((key, i) => [key, match?.[i + 1] ?? '']),
			),
			route: { id: `/(app)${route.id}` },
		};

		return {
			place,
			show: () => {
				page.url = place.url;
				page.params = place.params;
				page.route = place.route;
				page.data = { ...base_data, ...scene.data?.(url.pathname) };
				shown.current = component;
			},
		};
	};

	set_find(find);

	// Links change page in the stage instead of loading it.
	document.addEventListener('click', (event) => {
		const link =
			event.target instanceof Element &&
			event.target.closest('a[href^="/"]');

		if (!link || event.defaultPrevented) return;
		event.preventDefault();
		void goto(link.getAttribute('href') ?? '/');
	});

	(await find(scene.start)).show();
	const target = document.getElementById('app');

	if (!target) throw new Error('[reel] no #app');
	mount(Stage, {
		target,
		props: { director, shown },
	});
	window.__reel = director;

	// On a phone it is closed, and this would open it.
	if (!scene.sidebar && !director.phone) {
		const toggle = await director.find('[data-sidebar=trigger]');

		if (toggle instanceof HTMLElement) toggle.click();
	}

	// The sidebar has closed and the first page has drawn.
	await director.wait(350);
	director.ready = true;
	await window.__reel_ready?.();
	await scene.script(director);
	await window.__reel_done?.();
}

start().catch((error) => {
	console.error(error);
	void window.__reel_failed?.(String(error));
});
