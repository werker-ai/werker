import { description_length } from '#lib/content.ts';
import { docs_linked_from } from '#lib/docs/links.ts';
import { describe, expect, it } from 'vitest';
import {
	doc_edges,
	doc_headings,
	doc_sections,
	doc_source,
	docs,
	linked_from,
} from './docs.ts';

describe('docs', () => {
	it('starts with the index, then follows its order', () => {
		expect(docs.map((doc) => doc.slug)).toEqual([
			'index',
			...docs_linked_from(doc_source('index') ?? ''),
		]);
	});

	it('describes each doc in a length a head tag may have', () => {
		for (const { description } of docs) {
			expect(description).not.toBe('');
			expect(description.length).toBeLessThanOrEqual(
				description_length,
			);
		}
	});

	it('only links docs that exist', () => {
		const slugs = new Set(docs.map((doc) => doc.slug));

		for (const { source, target } of doc_edges)
			expect(slugs, `${source} links to ${target}`).toContain(target);
	});

	it("knows a doc's headings and what links to it", () => {
		expect(doc_headings('self-hosting')).toContainEqual({
			id: 'on-coolify',
			text: 'On Coolify',
			depth: 2,
		});
		expect(linked_from('self-hosting')).toContainEqual(
			expect.objectContaining({ slug: 'index' }),
		);
	});

	it('gives search every heading with an id to open', () => {
		for (const section of doc_sections)
			expect(Boolean(section.heading)).toBe(Boolean(section.id));
	});
});
