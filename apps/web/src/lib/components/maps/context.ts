import type { MapKind } from '#lib/maps/types.js';
import { getContext, setContext } from 'svelte';

/**
 * What the cards read as it changes. Svelte Flow copies node data, so
 * a value put there would not update.
 */
export type MapState = {
	readonly selected: string | null;
	readonly shown: ReadonlySet<MapKind>;
};

const key = Symbol('map');

export const set_map = (state: MapState) => setContext(key, state);

export const get_map = () => getContext<MapState>(key);
