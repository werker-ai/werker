import { describe, expect, it } from 'vitest';
import {
	doc_edges,
	doc_headings,
	doc_sections,
	doc_slugs,
	docs,
	linked_from,
} from './docs.ts';

describe('docs', () => {
	it('are each in one group, and every grouped doc exists', () => {
		expect(docs.map((doc) => doc.slug).sort()).toEqual(
			[...doc_slugs].sort(),
		);
	});

	it('only link docs that exist', () => {
		for (const { source, target } of doc_edges)
			expect(doc_slugs, `${source} links to ${target}`).toContain(
				target,
			);
	});

	it('know their headings and what links to them', () => {
		expect(doc_headings('self-hosting')).toContainEqual({
			id: 'on-coolify',
			text: 'On Coolify',
			depth: 2,
		});
		expect(linked_from('self-hosting')).toContainEqual({
			slug: 'getting-started',
			title: 'Getting started',
		});
	});

	it('give search every heading with an id to open', () => {
		for (const section of doc_sections)
			expect(Boolean(section.heading)).toBe(Boolean(section.id));
	});
});
