import { describe, expect, it } from 'vitest';
import {
	doc_href,
	docs_linked_from,
	with_absolute_links,
} from './links.ts';

const repository = 'https://github.com/werker-ai/werker/blob/main';
const code = 'engineering/sandboxes';

describe('doc_href', () => {
	it.each([
		['sandboxes.md', 'projects', '/docs/sandboxes'],
		['./sandboxes.md#limits', 'projects', '/docs/sandboxes#limits'],
		['engineering/ui.md', 'projects', '/docs/engineering/ui'],
		['ui.md#a', code, '/docs/engineering/ui#a'],
		['../projects.md', code, '/docs/projects'],
		['../pages/security.md', 'projects', '/security'],
		['../../pages/security.md#a', code, '/security#a'],
		[
			'../../../../../README.md',
			'projects',
			`${repository}/README.md`,
		],
		[
			'../../../../../../packages/ui/README.md#a',
			code,
			`${repository}/packages/ui/README.md#a`,
		],
	])('%s in %s leads to %s', (written, from, href) => {
		expect(doc_href(written, from)).toBe(href);
	});

	it.each(['#limits', 'https://example.com/a.md', 'mailto:a@b.c'])(
		'keeps %s as written',
		(written) => {
			expect(doc_href(written, code)).toBeUndefined();
		},
	);
});

describe('docs_linked_from', () => {
	it('lists each doc once, and no other link', () => {
		expect(
			docs_linked_from(
				'[a](a.md) [b](../b.md#x) [a](./a.md#y) [r](../../../../../../README.md) [w](https://x.y/z.md)',
				code,
			),
		).toEqual(['engineering/a', 'b']);
	});

	it('does not read links in a code fence', () => {
		expect(
			docs_linked_from(
				'```md\n[a](a.md)\n```\n\n[b](b.md)',
				'projects',
			),
		).toEqual(['b']);
	});
});

describe('with_absolute_links', () => {
	it('changes only links out of the docs', () => {
		expect(
			with_absolute_links(
				'[a](a.md#x) [r](../../../../../README.md) [p](../pages/status.md) [h](#h)',
				'projects',
			),
		).toBe(
			`[a](a.md#x) [r](${repository}/README.md) [p](https://werker.cloud/status) [h](#h)`,
		);
	});
});
