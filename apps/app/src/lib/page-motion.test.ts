import { expect, test } from 'vitest';
import { motion_kind } from './page-motion.ts';

const place = (id: string | null, path: string) => ({
	route: { id },
	url: new URL(path, 'https://example.com'),
});

const kind = (
	from: [string | null, string],
	to: [string | null, string],
) => motion_kind({ from: place(...from), to: place(...to) });

test('describing work, following it and opening what was made are one surface', () => {
	expect(
		kind(['/(app)/new', '/new'], ['/(app)/new/[id]', '/new/1']),
	).toBe('creation');
	expect(
		kind(
			['/(app)/new/[id]', '/new/1'],
			['/(app)/runs/[id]', '/runs/1'],
		),
	).toBe('creation');
	expect(
		kind(
			['/(app)/new/[id]', '/new/1'],
			['/(app)/factories/[id]', '/factories/1'],
		),
	).toBe('creation');
});

test('another page moves as a page, also inside one item', () => {
	expect(
		kind(
			['/(app)/agents', '/agents'],
			['/(app)/agents/[id]', '/agents/1'],
		),
	).toBe('page');
	expect(
		kind(
			['/(app)/factories/[id]', '/factories/1'],
			['/(app)/factories/[id]/team', '/factories/1/team'],
		),
	).toBe('page');
});

test('a tab or another parameter of the same page is not a move', () => {
	const agent = '/(app)/agents/[id]';

	expect(
		kind([agent, '/agents/1'], [agent, '/agents/1?tab=setup']),
	).toBe(undefined);
});

test('signing in or out is not shown as a move', () => {
	expect(
		kind(
			['/sign-in', '/sign-in'],
			['/(app)/dashboard', '/dashboard'],
		),
	).toBe(undefined);
	expect(
		motion_kind({ from: null, to: place('/(app)/new', '/new') }),
	).toBe(undefined);
});
