import * as db_api from '@werkerai/db';
import type {
	Factory,
	FactoryStarter,
	RunEvent,
	WorkspaceModel,
	WorkspaceModels,
} from '@werkerai/domain';
import { beforeEach, expect, test, vi } from 'vitest';
import * as connections from '../connections/connections.ts';
import { apply_change, ask_change, read_change } from './changes.ts';
import {
	edit_starter_member,
	edit_starter_settings,
} from './edits.ts';
import {
	list_starter_overviews,
	preview_starter_copy,
} from './overviews.ts';

vi.mock('@werkerai/db', async (original) => ({
	...(await original<typeof import('@werkerai/db')>()),
	apply_starter_proposal: vi.fn(),
	get_factory: vi.fn(),
	get_factory_starter: vi.fn(),
	get_change: vi.fn(),
	get_latest_change: vi.fn(),
	get_planning_model: vi.fn(),
	list_factory_starters: vi.fn(),
	list_starter_factories: vi.fn(),
	queue_change: vi.fn(),
	read_run_events: vi.fn(),
	read_starter_work: vi.fn(),
	update_factory_starter_content: vi.fn(),
}));

vi.mock('../connections/connections.ts', async (original) => ({
	...(await original<
		typeof import('../connections/connections.ts')
	>()),
	list_workspace_tools: vi.fn(),
}));

// SAFETY: @werkerai/db is mocked, so db is only handed on, never used.
const db = {} as db_api.Db;
const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;

const lead = {
	role: 'lead' as const,
	name: 'Editor',
	instructions: 'Plan the docs.',
	responsibilities: 'Plans.',
	model_id: 'a/lead',
	allowed_tools: [],
};

const writer = {
	role: 'member' as const,
	name: 'Writer',
	instructions: 'Write pages.',
	responsibilities: 'Writes.',
	model_id: 'a/one',
	allowed_tools: ['shell'],
};

const starter: FactoryStarter = {
	id: id(1),
	name: 'Docs team',
	description: 'Writes docs.',
	teams: [{ name: 'Team', purpose: '' }],
	members: [lead, writer],
	conversation_prompt: null,
	turn_limit: null,
	listen: true,
	updated_at: '2026-11-27 10:00:00+00',
	is_default: false,
};

const model = (model_id: string, allowed = true): WorkspaceModel => ({
	id: model_id,
	label: model_id,
	adapter: 'openai',
	connection_id: `c-${model_id}`,
	available: true,
	allowed,
});

const target = { kind: 'starter', id: id(1) } as const;

const workspace_models = (
	...models: WorkspaceModel[]
): (() => Promise<WorkspaceModels>) => {
	return () =>
		Promise.resolve({ checks: [], models, restricted: false });
};

beforeEach(() => {
	vi.clearAllMocks();
	vi.mocked(db_api.get_factory_starter).mockResolvedValue(starter);
	vi.mocked(db_api.get_planning_model).mockResolvedValue(null);
	vi.mocked(connections.list_workspace_tools).mockResolvedValue({
		tools: ['shell', 'look_up', 'classify', 'mcp_call_tool'],
		labels: [],
		abilities: [],
	});
	vi.mocked(db_api.queue_change).mockResolvedValue({
		change_id: id(2),
		run_id: id(3),
		name: 'Docs team',
	});
});

test('a request is checked before anything is read', async () => {
	const get_models = workspace_models(model('a/one'));

	await expect(
		ask_change(db, 't', target, '  ', get_models),
	).rejects.toThrow('Say what to change.');
	await expect(
		ask_change(db, 't', target, 'x'.repeat(4001), get_models),
	).rejects.toThrow('longer than 4000');
	expect(
		await ask_change(
			db,
			't',
			{ kind: 'starter', id: 'docs' },
			'Add a tester',
			get_models,
		),
	).toBeUndefined();
	expect(db_api.get_factory_starter).not.toHaveBeenCalled();
});

test('a change runs on the planning model, with what the workspace offers', async () => {
	vi.mocked(db_api.get_planning_model).mockResolvedValue('a/plan');

	const by = {
		source: 'user' as const,
		actor_label: 'ada@example.com',
	};

	expect(
		await ask_change(
			db,
			't',
			target,
			' Add a tester ',
			workspace_models(
				model('a/one'),
				model('a/plan'),
				model('a/off', false),
			),
			{ by },
		),
	).toEqual({
		change_id: id(2),
		run_id: id(3),
		name: 'Docs team',
	});
	expect(db_api.queue_change).toHaveBeenCalledWith(
		db,
		't',
		target,
		{
			request: 'Add a tester',
			model: { model_id: 'a/plan', connection_id: 'c-a/plan' },
			error: undefined,
			offered_models: ['a/one', 'a/plan'],
			offered_tools: ['shell', 'classify', 'mcp_call_tool'],
			base: undefined,
			auto_apply: false,
		},
		by,
	);
});

test('without a usable planning model the lead’s model runs it', async () => {
	vi.mocked(db_api.get_planning_model).mockResolvedValue(
		'gone/model',
	);

	await ask_change(
		db,
		't',
		target,
		'Add a tester',
		workspace_models(model('a/one'), model('a/lead')),
	);

	expect(
		vi.mocked(db_api.queue_change).mock.calls[0]?.[3],
	).toMatchObject({ model: { model_id: 'a/lead' } });
});

test('with no model at all the change is queued without one, as failed with why', async () => {
	await ask_change(
		db,
		't',
		target,
		'Add a tester',
		workspace_models(),
	);

	expect(
		vi.mocked(db_api.queue_change).mock.calls[0]?.[3],
	).toMatchObject({
		request: 'Add a tester',
		model: null,
		error: expect.any(String),
	});
});

const row = {
	id: id(2),
	target,
	name: 'Docs team',
	auto_apply: false,
	base: null,
	run_id: id(3),
	request: 'Make the writer brief',
	proposal: null,
	stale: false,
	error: null,
	requested_by: 'ada@example.com',
	created_at: '2026-11-27 10:05:00+00',
};

test('a proposal is shown against the starter now', async () => {
	vi.mocked(db_api.get_latest_change).mockResolvedValue({
		...row,
		status: 'proposed',
		proposal: {
			summary: 'Shorter pages.',
			content: {
				...starter,
				members: [
					lead,
					{ ...writer, instructions: 'Write short pages.' },
				],
			},
		},
	});

	const state = await read_change(db, 't', target);

	expect(state.events).toEqual([]);
	expect(state.change?.changes).toMatchObject([
		{ part: { label: 'Writer' }, field: 'instructions' },
	]);
	expect(db_api.read_run_events).not.toHaveBeenCalled();
});

test('a change being worked on carries what its run has said', async () => {
	vi.mocked(db_api.get_latest_change).mockResolvedValue({
		...row,
		status: 'working',
	});

	const said: RunEvent = {
		id: 1,
		at: '2026-11-27 10:06:00+00',
		kind: 'creation',
		text: 'Thinking',
		data: { type: 'generating' },
	};

	vi.mocked(db_api.read_run_events).mockResolvedValue({
		events: [said, { ...said, id: 2, data: null }],
		run: {
			status: 'running',
			result: null,
			error: null,
			needs: null,
			started_at: null,
			finished_at: null,
		},
	});

	const state = await read_change(db, 't', target);

	expect(state.events).toEqual([said]);
	expect(state.change?.changes).toEqual([]);
	expect(
		await read_change(db, 't', { kind: 'starter', id: 'bad' }),
	).toEqual({
		change: null,
		events: [],
	});
});

test('a proposal that is not a team is not applied', async () => {
	vi.mocked(db_api.get_change).mockResolvedValue({
		...row,
		status: 'proposed',
		proposal: {
			summary: '',
			content: { ...starter, members: [lead] },
		},
	});

	await expect(apply_change(db, 't', id(2))).rejects.toThrow(
		'one lead and at least one member',
	);
	expect(db_api.apply_starter_proposal).not.toHaveBeenCalled();
	expect(await apply_change(db, 't', 'bad')).toBeUndefined();
});

const factory = (
	factory_id: string,
	overrides: Partial<Factory> = {},
): Factory => ({
	id: factory_id,
	name: `Factory ${factory_id.slice(-1)}`,
	description: '',
	brief: null,
	conversation_prompt: null,
	turn_limit: null,
	listen: true,
	starter: { id: starter.id, name: starter.name },
	teams: [{ id: 'team1', name: 'Team', purpose: '', position: 0 }],
	members: [
		{ id: 'm1', agent_id: 'a1', team_id: null, ...lead },
		{ id: 'm2', agent_id: 'a2', team_id: 'team1', ...writer },
	],
	...overrides,
});

test('an overview has the figures and the factories that drifted', async () => {
	vi.mocked(db_api.list_factory_starters).mockResolvedValue([
		starter,
		{ ...starter, id: id(9), name: 'Unused' },
	]);
	vi.mocked(db_api.read_starter_work).mockResolvedValue([
		{
			starter_id: starter.id,
			factories: 2,
			finished: 4,
			done: 3,
			cost_typical: 0.4,
			complete: true,
		},
	]);
	vi.mocked(db_api.list_starter_factories).mockResolvedValue([
		factory(id(5)),
		factory(id(6), { turn_limit: 3 }),
	]);

	const [docs, unused] = await list_starter_overviews(db, 't');

	expect(docs?.outcomes).toMatchObject({
		factories: 2,
		succeeded: 0.75,
		enough: true,
	});
	expect(docs?.drift).toEqual([
		{
			factory_id: id(6),
			factory_name: 'Factory 6',
			changes: [expect.objectContaining({ field: 'turn_limit' })],
		},
	]);
	expect(unused?.outcomes).toMatchObject({
		factories: 0,
		succeeded: null,
		enough: false,
	});
	expect(unused?.drift).toEqual([]);
});

test('a copy preview is from the starter to the factory', async () => {
	vi.mocked(db_api.get_factory).mockResolvedValue(
		factory(id(5), { listen: false }),
	);

	expect(await preview_starter_copy(db, 't', id(5))).toMatchObject({
		starter_id: id(1),
		factory_id: id(5),
		changes: [{ field: 'listen', before: true, after: false }],
	});

	vi.mocked(db_api.get_factory).mockResolvedValue(
		factory(id(5), { starter: null }),
	);
	expect(await preview_starter_copy(db, 't', id(5))).toBeUndefined();
});

test('a member edit keeps its role and refuses a model not offered', async () => {
	const get_models = workspace_models(model('a/one'));

	vi.mocked(db_api.update_factory_starter_content).mockResolvedValue(
		true,
	);

	await expect(
		edit_starter_member(
			db,
			't',
			id(1),
			{ ...writer, model_id: 'b/new', index: 1 },
			get_models,
		),
	).rejects.toThrow('Writer cannot have model b/new');

	expect(
		await edit_starter_member(
			db,
			't',
			id(1),
			{ ...writer, name: ' Author ', index: 1 },
			get_models,
		),
	).toEqual({ starter_id: id(1), starter_name: 'Docs team' });
	expect(db_api.update_factory_starter_content).toHaveBeenCalledWith(
		db,
		't',
		id(1),
		expect.objectContaining({
			members: [lead, { ...writer, name: 'Author' }],
		}),
		{ source: 'system', reason: 'Edited Author' },
		starter.updated_at,
	);
	expect(
		await edit_starter_member(
			db,
			't',
			id(1),
			{ ...writer, index: 5 },
			get_models,
		),
	).toBeUndefined();
});

test('an edit over a starter written since is refused', async () => {
	vi.mocked(db_api.update_factory_starter_content).mockResolvedValue(
		false,
	);

	await expect(
		edit_starter_settings(db, 't', id(1), {
			conversation_prompt: ' ',
			turn_limit: 6,
			listen: false,
		}),
	).rejects.toThrow('The starter changed while you edited it.');
	expect(
		vi.mocked(db_api.update_factory_starter_content).mock
			.calls[0]?.[3],
	).toEqual({
		teams: starter.teams,
		members: starter.members,
		conversation_prompt: null,
		turn_limit: 6,
		listen: false,
	});
	await expect(
		edit_starter_settings(db, 't', id(1), {
			conversation_prompt: null,
			turn_limit: 0,
			listen: true,
		}),
	).rejects.toThrow('The turn limit must be a whole number');
});
