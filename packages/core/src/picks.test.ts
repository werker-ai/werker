import * as db_api from '@werkerai/db';
import { beforeEach, expect, test, vi } from 'vitest';
import type { Database } from './database.ts';
import { list_mentionable, resolve_picks } from './picks.ts';

vi.mock('@werkerai/db', async (original) => ({
	...(await original<typeof import('@werkerai/db')>()),
	read_picks: vi.fn(),
	list_pickable: vi.fn(),
}));

// SAFETY: @werkerai/db is mocked, so db is only handed on, never used.
const db = {} as Database;
const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;

const tavily = {
	id: id(1),
	name: 'Tavily',
	adapter: 'http',
	service: 'tavily',
};

const found = {
	connections: [tavily],
	agents: [
		{ id: id(2), name: 'Link Checker', instructions: 'Checks.' },
	],
	workflows: [{ id: id(3), name: 'Report', steps: [] }],
	project: { id: id(4), name: 'todo-app', file_count: 3 },
	starter: null,
};

const nothing = {
	connections: [],
	agents: [],
	workflows: [],
	project: null,
	starter: null,
};

beforeEach(() => {
	vi.clearAllMocks();
	vi.mocked(db_api.read_picks).mockResolvedValue(found);
});

test('what can be mentioned marks the connections that search', async () => {
	vi.mocked(db_api.list_pickable).mockResolvedValue({
		connections: [
			tavily,
			{ id: id(5), name: 'GitHub', adapter: 'github', service: null },
		],
		agents: [],
		workflows: [],
		projects: [{ id: id(4), name: 'todo-app' }],
		starters: [{ id: id(6), name: 'Docs team', teams: ['Team'] }],
	});

	expect(await list_mentionable(db, 'workspace')).toEqual({
		connections: [
			{ id: id(1), name: 'Tavily', adapter: 'http', search: true },
			{ id: id(5), name: 'GitHub', adapter: 'github', search: false },
		],
		agents: [],
		workflows: [],
		projects: [{ id: id(4), name: 'todo-app' }],
		starters: [{ id: id(6), name: 'Docs team', teams: ['Team'] }],
	});
});

test('nothing picked is kept as nothing', async () => {
	vi.mocked(db_api.read_picks).mockResolvedValue(nothing);

	expect(
		await resolve_picks(db, 'workspace', undefined, null),
	).toBeNull();
	expect(await resolve_picks(db, 'workspace', {}, 'UTC')).toBeNull();
	expect(
		await resolve_picks(db, 'workspace', { now: false }, 'UTC'),
	).toBeNull();
});

test('picks are kept with the names the workspace has, and the schedule in the person’s zone', async () => {
	const picks = await resolve_picks(
		db,
		'workspace',
		{
			connection_ids: [id(1), id(1)],
			agent_ids: [id(2)],
			workflow_ids: [id(3)],
			project_id: id(4),
			kind: 'workflow',
			now: true,
			schedule: { every: 'week', minute: 15, hour: 18, weekday: 5 },
		},
		'Europe/London',
	);

	// Asked for once each, by the workspace.
	expect(db_api.read_picks).toHaveBeenCalledWith(db, 'workspace', {
		connection_ids: [id(1)],
		agent_ids: [id(2)],
		workflow_ids: [id(3)],
		project_id: id(4),
		starter_id: null,
	});
	expect(picks).toEqual({
		connections: [{ id: id(1), name: 'Tavily', search: true }],
		agents: [{ id: id(2), name: 'Link Checker' }],
		workflows: [{ id: id(3), name: 'Report' }],
		project: { id: id(4), name: 'todo-app' },
		starter: null,
		kind: 'workflow',
		now: true,
		schedule: {
			every: 'week',
			minute: 15,
			hour: 18,
			weekday: 5,
			time_zone: 'Europe/London',
		},
	});
});

test('something the workspace does not have is refused', async () => {
	vi.mocked(db_api.read_picks).mockResolvedValue(nothing);

	await expect(
		resolve_picks(db, 'workspace', { connection_ids: [id(1)] }, null),
	).rejects.toThrow('no longer connected');
	await expect(
		resolve_picks(db, 'workspace', { agent_ids: [id(2)] }, null),
	).rejects.toThrow('member of a factory');
	await expect(
		resolve_picks(db, 'workspace', { workflow_ids: [id(3)] }, null),
	).rejects.toThrow('no longer exists');
	await expect(
		resolve_picks(db, 'workspace', { project_id: id(4) }, null),
	).rejects.toThrow('project mentioned no longer exists');
});

test('what is not an ID, too many, or a schedule Werker cannot run, is refused before the database', async () => {
	await expect(
		resolve_picks(db, 'workspace', { project_id: 'todo-app' }, null),
	).rejects.toThrow(TypeError);
	await expect(
		resolve_picks(db, 'workspace', { agent_ids: ['x'] }, null),
	).rejects.toThrow('not known');
	await expect(
		resolve_picks(
			db,
			'workspace',
			{ connection_ids: Array.from({ length: 9 }, (_, n) => id(n)) },
			null,
		),
	).rejects.toThrow('at most 8');
	expect(db_api.read_picks).not.toHaveBeenCalled();

	vi.mocked(db_api.read_picks).mockResolvedValue(nothing);
	await expect(
		resolve_picks(
			db,
			'workspace',
			{
				schedule: { every: 'day', minute: 61, hour: 25, weekday: 1 },
			},
			'UTC',
		),
	).rejects.toThrow('The minute must be from 0 to 59.');
});

test('a team cannot be given a project, saved work or a schedule', async () => {
	vi.mocked(db_api.read_picks).mockResolvedValue({
		...nothing,
		project: found.project,
	});

	await expect(
		resolve_picks(
			db,
			'workspace',
			{ kind: 'factory', project_id: id(4) },
			null,
		),
	).rejects.toThrow('A team cannot be given');

	vi.mocked(db_api.read_picks).mockResolvedValue({
		...nothing,
		connections: [tavily],
	});
	expect(
		await resolve_picks(
			db,
			'workspace',
			{ kind: 'factory', connection_ids: [id(1)] },
			null,
		),
	).toMatchObject({ kind: 'factory' });
});

test('a starter is kept as picked and makes a team', async () => {
	const starter = { id: id(6), name: 'Docs team' };

	vi.mocked(db_api.read_picks).mockResolvedValue({
		...nothing,
		starter,
	});

	expect(
		await resolve_picks(db, 'workspace', { starter_id: id(6) }, null),
	).toMatchObject({ starter, kind: null });
	await expect(
		resolve_picks(
			db,
			'workspace',
			{ starter_id: id(6), kind: 'workflow' },
			null,
		),
	).rejects.toThrow('A starter makes a team.');

	vi.mocked(db_api.read_picks).mockResolvedValue({
		...nothing,
		starter,
		project: found.project,
	});
	await expect(
		resolve_picks(
			db,
			'workspace',
			{ starter_id: id(6), project_id: id(4) },
			null,
		),
	).rejects.toThrow('A team made from a starter cannot be given');

	vi.mocked(db_api.read_picks).mockResolvedValue(nothing);
	await expect(
		resolve_picks(db, 'workspace', { starter_id: id(6) }, null),
	).rejects.toThrow('starter mentioned no longer exists');
	await expect(
		resolve_picks(db, 'workspace', { starter_id: 'docs' }, null),
	).rejects.toThrow('starter mentioned is not known');
});
