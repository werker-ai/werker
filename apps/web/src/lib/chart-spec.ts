/** A chart a step asked for in a ```chart block. */
export type ChartSpec = {
	type: 'bar' | 'line' | 'area';
	title: string | null;
	x: string;
	y: string[];
	data: Record<string, string | number>[];
};

/** Most points a chart block can draw. */
const max_points = 500;

/**
 * A chart block's JSON as a spec, or a reason it cannot be drawn.
 * `y` defaults to every numeric key other than `x`.
 */
export function parse_chart_spec(
	text: string,
): { spec: ChartSpec } | { problem: string } {
	let value: unknown;

	try {
		value = JSON.parse(text);
	} catch {
		return { problem: 'The chart is not valid JSON.' };
	}

	if (!value || typeof value !== 'object' || Array.isArray(value))
		return { problem: 'The chart must be a JSON object.' };
	const raw = value as Record<string, unknown>;
	const type = raw.type ?? 'bar';

	if (type !== 'bar' && type !== 'line' && type !== 'area')
		return { problem: 'The chart type must be bar, line or area.' };

	if (!Array.isArray(raw.data) || raw.data.length === 0)
		return { problem: 'The chart needs data: a list of objects.' };

	const data = raw.data
		.slice(0, max_points)
		.filter(
			(point): point is Record<string, string | number> =>
				!!point && typeof point === 'object' && !Array.isArray(point),
		);

	const first = data[0];

	if (!first)
		return { problem: 'The chart needs data: a list of objects.' };
	const x = typeof raw.x === 'string' ? raw.x : Object.keys(first)[0];

	if (!x || !(x in first))
		return { problem: 'The chart needs x: the key for its labels.' };

	let keys: unknown[] = Object.keys(first).filter(
		(key) => key !== x && typeof first[key] === 'number',
	);

	if (Array.isArray(raw.y)) keys = raw.y;
	else if (typeof raw.y === 'string') keys = [raw.y];

	const y = keys.filter(
		(key): key is string => typeof key === 'string',
	);

	if (!y.length || !y.every((key) => typeof first[key] === 'number'))
		return {
			problem: 'The chart needs y: keys with numeric values.',
		};

	return {
		spec: {
			type,
			title: typeof raw.title === 'string' ? raw.title : null,
			x,
			y,
			data,
		},
	};
}
