/**
 * What `apps/reels` records: the app's frame and its pages. Nothing in
 * the app imports this, so it is not in the build. Its types are in
 * `reels-types.d.ts`.
 */
export { default as Layout } from './routes/(app)/+layout.svelte';

/** Each page's file, to its module. */
export const pages = import.meta.glob(
	// `?` because a glob reads brackets as a group.
	'./routes/?app?/**/+page.svelte',
);
