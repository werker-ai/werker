import { describe, expect, it } from 'vitest';
import {
	doc_href,
	docs_linked_from,
	with_absolute_links,
} from './links.ts';

const repository = 'https://github.com/werker-ai/werker/blob/main';

describe('doc_href', () => {
	it.each([
		['sandboxes.md', '/docs/sandboxes'],
		['../pages/security.md', '/security'],
		['./sandboxes.md#limits', '/docs/sandboxes#limits'],
		['../../../../../README.md', `${repository}/README.md`],
		[
			'assets/mark.html',
			`${repository}/apps/site/src/content/docs/assets/mark.html`,
		],
		[
			'../../../../../docs/index.md#a',
			`${repository}/docs/index.md#a`,
		],
	])('%s leads to %s', (written, href) => {
		expect(doc_href(written)).toBe(href);
	});

	it.each(['#limits', 'https://example.com/a.md', 'mailto:a@b.c'])(
		'keeps %s as written',
		(written) => {
			expect(doc_href(written)).toBeUndefined();
		},
	);
});

describe('docs_linked_from', () => {
	it('lists each doc once, and no other link', () => {
		expect(
			docs_linked_from(
				'[a](a.md) [b](b.md#x) [a](./a.md#y) [r](../README.md) [w](https://x.y/z.md)',
			),
		).toEqual(['a', 'b']);
	});

	it('does not read links in a code fence', () => {
		expect(
			docs_linked_from('```md\n[a](a.md)\n```\n\n[b](b.md)'),
		).toEqual(['b']);
	});
});

describe('with_absolute_links', () => {
	it('changes only links out of the docs', () => {
		expect(
			with_absolute_links(
				'[a](a.md#x) [r](../../../../../README.md) [h](#h)',
			),
		).toBe(`[a](a.md#x) [r](${repository}/README.md) [h](#h)`);
	});
});
