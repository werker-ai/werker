import { describe, expect, it } from 'vitest';
import {
	doc_matches,
	search_docs,
	section_href,
	type DocSection,
} from './search.ts';

const section = (
	slug: string,
	heading: string,
	text: string,
): DocSection => ({
	slug,
	title: slug,
	aliases: slug === 'scores' ? ['grading'] : [],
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

	it('finds a doc by another of its names', () => {
		expect(headings('grading')).toEqual(['Scales']);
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

describe('doc_matches', () => {
	const doc = {
		slug: 'engineering/ui',
		title: 'UI design',
		aliases: ['look and feel'],
	};

	it.each(['ui des', 'LOOK', 'engineering', ' '])(
		'finds it by "%s"',
		(typed) => {
			expect(doc_matches(doc, typed)).toBe(true);
		},
	);

	it('does not find it by anything else', () => {
		expect(doc_matches(doc, 'sandbox')).toBe(false);
	});
});

describe('section_href', () => {
	it('opens a section, with what was searched for when given', () => {
		const at = { slug: 'engineering/ui', id: 'lists' };

		expect(section_href(at)).toBe('/docs/engineering/ui#lists');
		expect(section_href(at, ' a b ')).toBe(
			'/docs/engineering/ui?find=a%20b#lists',
		);
		expect(section_href({ slug: 'projects', id: '' }, '')).toBe(
			'/docs/projects',
		);
	});
});
