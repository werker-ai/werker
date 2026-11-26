import type { Db } from '@werkerai/db';
import { expect, test, vi } from 'vitest';
import {
	get_team_setup,
	read_team_setup,
	set_up_team,
	start_team_setup,
} from './factory-team.ts';

const mocks = vi.hoisted(() => ({
	failure: vi.fn(),
	audit: vi.fn(),
	queue: vi.fn(),
}));

vi.mock('@werkerai/db', async (original) => ({
	...(await original<typeof import('@werkerai/db')>()),
	get_factory: async () => ({
		name: 'factory',
		members: [{ role: 'lead', model_id: 'model' }],
	}),
	queue_team_setup: mocks.queue,
	record_team_setup_failure: mocks.failure,
}));

vi.mock('./connections.ts', async (original) => ({
	...(await original<typeof import('./connections.ts')>()),
	run_model_connection: async () => 'connection',
}));

vi.mock('./audit.ts', async (original) => ({
	...(await original<typeof import('./audit.ts')>()),
	record_system_action: mocks.audit,
}));

// SAFETY: these paths return before accessing the database or use mocks.
const db = {} as Db;

test('an audit failure does not mark a queued team setup as failed', async () => {
	mocks.queue.mockResolvedValueOnce({
		queued: true,
		run_id: 'run-one',
	});
	mocks.audit.mockRejectedValueOnce(new Error('audit unavailable'));
	const log = vi.spyOn(console, 'error').mockImplementation(() => {});

	await start_team_setup(
		db,
		'tenant',
		'00000000-0000-4000-8000-000000000003',
	);
	expect(mocks.audit).toHaveBeenCalledOnce();
	expect(mocks.failure).not.toHaveBeenCalled();
	expect(log).toHaveBeenCalledOnce();
	log.mockRestore();
});

test('something that is not a factory ID has no team to set up or follow', async () => {
	expect(
		await set_up_team(db, 'tenant', 'not-an-id'),
	).toBeUndefined();
	expect(await get_team_setup(db, 'tenant', 'not-an-id')).toBeNull();
	expect(await read_team_setup(db, 'tenant', 'not-an-id')).toEqual({
		setup: null,
		events: [],
	});
});
