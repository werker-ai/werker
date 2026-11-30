import { onMount } from 'svelte';
import { page } from './state.svelte.ts';

type Go = (path: string) => void | Promise<void>;

let go: Go = () => {};
const after = new Set<(navigation: { type: string }) => void>();

/** The stage says how to change page. */
export const set_go = (next: Go) => {
	go = next;
};

export const goto = async (path: string | URL) => {
	await go(String(path));

	for (const callback of after) callback({ type: 'goto' });
};

export const after_navigate = (
	callback: (navigation: { type: string }) => void,
) => {
	onMount(() => {
		after.add(callback);

		return () => after.delete(callback);
	});
};

export const before_navigate = () => {};
export const on_navigate = () => {};

export const invalidate = async () => {
	page.data = { ...page.data };
};

export const invalidate_all = invalidate;
export const preload_data = async () => {};
export const preload_code = async () => {};
export const push_state = () => {};
export const replace_state = () => {};
export const refresh_all = invalidate;
