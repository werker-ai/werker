import { describe, expect, it } from 'vitest';
import {
	mention_ranges,
	mention_segments,
} from './mention-ranges.ts';

describe('mention_ranges', () => {
	it('finds known handles at the start of a word, ignoring case', () => {
		const text = 'Ask @Lead and (@specialist-a), not @nobody.';

		expect(
			mention_ranges(text, ['lead', 'specialist-a']).map((range) =>
				text.slice(range.start, range.end),
			),
		).toEqual(['@Lead', '@specialist-a']);
	});

	it('needs the whole handle and a word start', () => {
		expect(mention_ranges('@leader', ['lead'])).toEqual([]);
		expect(mention_ranges('mail me@lead', ['lead'])).toEqual([]);
		expect(mention_ranges('@lead', ['lead'])).toEqual([
			{ start: 0, end: 5 },
		]);
	});

	it('finds nothing without handles', () => {
		expect(mention_ranges('@lead', [])).toEqual([]);
	});
});

describe('mention_segments', () => {
	it('covers every character once, in order', () => {
		const text = 'Use @tavily\nin @site now';
		const segments = mention_segments(text, ['tavily', 'site']);

		expect(segments.map((segment) => segment.text).join('')).toBe(
			text,
		);
		expect(segments).toEqual([
			{ text: 'Use ', mention: false },
			{ text: '@tavily', mention: true },
			{ text: '\nin ', mention: false },
			{ text: '@site', mention: true },
			{ text: ' now', mention: false },
		]);
	});

	it('keeps text with no mention as one plain segment', () => {
		expect(mention_segments('plain', ['x'])).toEqual([
			{ text: 'plain', mention: false },
		]);
		expect(mention_segments('', ['x'])).toEqual([]);
	});
});
