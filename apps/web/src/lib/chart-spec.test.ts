import { expect, test } from 'vitest';
import { parse_chart_spec } from './chart-spec.ts';

test('reads a chart, taking numeric keys as series by default', () => {
	expect(
		parse_chart_spec(
			'{"type":"line","title":"Links","data":[{"page":"/","broken":2,"ok":9}]}',
		),
	).toEqual({
		spec: {
			type: 'line',
			title: 'Links',
			x: 'page',
			y: ['broken', 'ok'],
			data: [{ page: '/', broken: 2, ok: 9 }],
		},
	});
});

test('says why a chart cannot be drawn', () => {
	expect(parse_chart_spec('nope')).toEqual({
		problem: 'The chart is not valid JSON.',
	});
	expect(parse_chart_spec('{"type":"pie","data":[{"a":1}]}')).toEqual(
		{
			problem: 'The chart type must be bar, line or area.',
		},
	);
	expect(parse_chart_spec('{"data":[{"a":"x","b":"y"}]}')).toEqual({
		problem: 'The chart needs y: keys with numeric values.',
	});
});
