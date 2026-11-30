import type { Component, Snippet } from 'svelte';

/**
 * The types of `reels.ts` as another workspace sees them, so it does
 * not have to type-check the app's SvelteKit routes.
 */
export type Shown = Component<{
	data: object;
	params: Readonly<Record<string, string>>;
	children?: Snippet;
}>;

declare const layout: Shown;

export { layout as Layout };

export const pages: Readonly<
	Record<string, () => Promise<{ default: Shown }>>
>;
