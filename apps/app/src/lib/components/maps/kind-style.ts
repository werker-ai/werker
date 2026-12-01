import type { MapKind } from '#lib/maps/types.js';

/** One chart colour per kind: they carry no status meaning. */
export const kind_edge: Record<MapKind, string> = {
	person: 'border-s-chart-1',
	app: 'border-s-chart-2',
	worker: 'border-s-chart-3',
	sandbox: 'border-s-chart-4',
	package: 'border-s-chart-5',
};

export const kind_dot: Record<MapKind, string> = {
	person: 'bg-chart-1',
	app: 'bg-chart-2',
	worker: 'bg-chart-3',
	sandbox: 'bg-chart-4',
	package: 'bg-chart-5',
};
