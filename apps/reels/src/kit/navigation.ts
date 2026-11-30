import { onMount, settled } from 'svelte';
import { page } from './state.svelte.ts';

type Place = {
	readonly url: URL;
	readonly params: Readonly<Record<string, string>>;
	readonly route: { readonly id: string | null };
};

type Navigation = {
	readonly type: 'goto';
	readonly from: Place | null;
	readonly to: Place;
	readonly complete: Promise<void>;
};

/** A page ready to be shown, and what shows it. */
export type Arrival = {
	readonly place: Place;
	readonly show: () => void;
};

type Find = (path: string) => Promise<Arrival>;

let find: Find | undefined;

const before = new Set<
	(navigation: Navigation) => void | Promise<void>
>();

const after = new Set<(navigation: Navigation) => void>();

/** The stage says what is at a path. */
export const set_find = (next: Find) => {
	find = next;
};

/**
 * Changes page as SvelteKit does: what `onNavigate` returned is waited
 * for, so the app's own page transitions run.
 */
export const goto = async (path: string | URL) => {
	if (!find) return;
	const { place, show } = await find(String(path));
	const shown = Promise.withResolvers<void>();

	const navigation: Navigation = {
		type: 'goto',
		from: { url: page.url, params: page.params, route: page.route },
		to: place,
		complete: shown.promise,
	};

	await Promise.all(
		[...before].map(async (callback) => callback(navigation)),
	);
	show();
	await settled();
	shown.resolve();

	for (const callback of after) callback(navigation);
};

const registered =
	<Callback>(callbacks: Set<Callback>) =>
	(callback: Callback) => {
		onMount(() => {
			callbacks.add(callback);

			return () => callbacks.delete(callback);
		});
	};

export const after_navigate = registered(after);
export const on_navigate = registered(before);
export const before_navigate = () => {};

export const invalidate = async () => {
	page.data = { ...page.data };
};

export const invalidate_all = invalidate;
export const preload_data = async () => {};
export const preload_code = async () => {};
export const push_state = () => {};
export const replace_state = () => {};
export const refresh_all = invalidate;
