import * as v from 'valibot';

const a_list = v.array(v.unknown());
const an_object = v.record(v.string(), v.unknown());
const a_string = v.string();
const a_number = v.number();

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

	if (v.is(a_list, value) || !v.is(an_object, value))
		return { problem: 'The chart must be a JSON object.' };
	const raw = value;
	const type = raw.type ?? 'bar';

	if (type !== 'bar' && type !== 'line' && type !== 'area')
		return { problem: 'The chart type must be bar, line or area.' };

	if (!v.is(a_list, raw.data) || raw.data.length === 0)
		return { problem: 'The chart needs data: a list of objects.' };

	const data = raw.data
		.slice(0, max_points)
		.filter(
			(point): point is Record<string, string | number> =>
				!v.is(a_list, point) && v.is(an_object, point),
		);

	const first = data[0];

	if (!first)
		return { problem: 'The chart needs data: a list of objects.' };
	const x = v.is(a_string, raw.x) ? raw.x : Object.keys(first)[0];

	if (!x || !(x in first))
		return { problem: 'The chart needs x: the key for its labels.' };

	let keys: unknown[] = Object.keys(first).filter(
		(key) => key !== x && v.is(a_number, first[key]),
	);

	if (v.is(a_list, raw.y)) keys = raw.y;
	else if (v.is(a_string, raw.y)) keys = [raw.y];

	const y = keys.filter((key): key is string => v.is(a_string, key));

	if (!y.length || !y.every((key) => v.is(a_number, first[key])))
		return {
			problem: 'The chart needs y: keys with numeric values.',
		};

	return {
		spec: {
			type,
			title: v.is(a_string, raw.title) ? raw.title : null,
			x,
			y,
			data,
		},
	};
}
