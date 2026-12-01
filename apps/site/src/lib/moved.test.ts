import { find_page } from '#lib/content.ts';
import { find_doc } from '#lib/server/docs.ts';
import { describe, expect, it } from 'vitest';
import { moved_to } from './moved.ts';

describe('moved_to', () => {
	it.each([
		['/docs', '/docs/getting-started'],
		['/self-hosting', '/docs/self-hosting'],
		['/self-hosting/', '/docs/self-hosting'],
		['/observability.md', '/docs/costs-and-traces.md'],
	])('%s is now %s, which exists', (before, now) => {
		expect(moved_to(before)).toBe(now);
		expect(
			find_doc(now.replace('/docs/', '').replace('.md', '')),
		).toBeDefined();
	});

	it.each(['/connections', '/architecture'])(
		'%s is no longer a page of its own',
		(path) => {
			expect(moved_to(path)).toBeDefined();
			expect(find_page(path.slice(1))).toBeUndefined();
		},
	);

	it.each(['/', '/pricing', '/docs/self-hosting'])(
		'%s has not moved',
		(path) => {
			expect(moved_to(path)).toBeUndefined();
		},
	);
});
