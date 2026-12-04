import type { WorkspaceModel } from '@werkerai/domain';
import { expect, test } from 'vitest';
import { admin_badges } from './admin-badges.ts';

const model = (
	id: string,
	state: Pick<WorkspaceModel, 'available' | 'allowed'>,
): WorkspaceModel => ({
	id,
	label: id,
	adapter: 'openai',
	connection_id: 'connection',
	...state,
});

test('counts members, connections and the models runs can use', () => {
	const badges = admin_badges({
		members: { members: [{}, {}, {}] },
		connections: [
			{ check_error: null, checked_at: '2026-11-28T09:14:00Z' },
			{ check_error: 'invalid_auth', checked_at: null },
			{ check_error: null, checked_at: null },
		],
		models: {
			models: [
				model('on', { available: true, allowed: true }),
				model('unchecked', { available: null, allowed: true }),
				model('off', { available: true, allowed: false }),
				model('gone', { available: false, allowed: true }),
			],
		},
	});

	expect(badges.members).toEqual({ count: 3, attention: 0 });
	expect(badges.connections).toEqual({ count: 3, attention: 1 });
	expect(badges.models).toEqual({ count: 2, attention: 0 });
});

test('a section whose data has not arrived has no badge', () => {
	const badges = admin_badges({ members: { members: [] } });

	expect(badges.members).toEqual({ count: 0, attention: 0 });
	expect(badges.connections).toBeUndefined();
	expect(badges.models).toBeUndefined();
});
