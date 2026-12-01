import { describe, expect, it } from 'vitest';
import { search_docs, type DocSection } from './search.ts';

const section = (
	slug: string,
	heading: string,
	text: string,
): DocSection => ({
	slug,
	title: slug,
	id: heading.toLowerCase(),
	heading,
	text,
});

const sections = [
	section('sandboxes', 'Network', 'What a run may reach.'),
	section('sandboxes', 'Limits', 'A network limit per run.'),
	section('scores', 'Scales', 'A score is a number from a run.'),
];

const headings = (query: string, limit = 8) =>
	search_docs(sections, query, limit).map(
		(hit) => hit.section.heading,
	);

describe('search_docs', () => {
	it('gives one section per doc, the heading match first', () => {
		expect(headings('network')).toEqual(['Network']);
		expect(headings('run')).toHaveLength(2);
	});

	it('needs every word, in any case and any order', () => {
		expect(headings('NUMBER score')).toEqual(['Scales']);
		expect(headings('network number')).toEqual([]);
	});

	it('finds nothing for an empty query, and stops at the limit', () => {
		expect(headings('  ')).toEqual([]);
		expect(headings('run', 1)).toHaveLength(1);
	});

	it('puts a doc for users before one about the code', () => {
		const both = ['engineering/a', 'b'].map((slug) =>
			section(slug, 'Keys', 'Where keys are kept.'),
		);

		expect(
			search_docs(both, 'keys', 8).map((hit) => hit.section.slug),
		).toEqual(['b', 'engineering/a']);
	});

	it('shows the text around the word', () => {
		const long = `${'before '.repeat(40)}needle ${'after '.repeat(40)}`;
		const [hit] = search_docs([section('a', 'A', long)], 'needle', 1);

		expect(hit?.excerpt).toMatch(/^….*needle.*…$/);
	});
});
