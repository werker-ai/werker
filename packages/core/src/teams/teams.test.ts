import { adapter_chat_models } from '@werkerai/connections';
import type { Db } from '@werkerai/db';
import * as db_api from '@werkerai/db';
import type { Factory, FactoryMember } from '@werkerai/domain';
import { beforeEach, expect, test, vi } from 'vitest';
import { send_factory_message } from '../factories/threads.ts';
import { edit_factory_teams } from './edit.ts';
import {
	factory_teams_problems,
	type FactoryTeamsInput,
} from './plan.ts';

vi.mock('@werkerai/db', async (original) => ({
	...(await original<typeof import('@werkerai/db')>()),
	get_factory: vi.fn(),
	get_latest_change: vi.fn(),
	list_factory_threads: vi.fn(),
	list_factory_thread_participants: vi.fn(),
	enqueue_factory_message: vi.fn(),
	list_connection_models: vi.fn(),
	list_allowed_models: vi.fn(),
	update_factory_teams: vi.fn(),
}));

// SAFETY: every database read and write used here is mocked.
const db = {} as Db;
const model_id = adapter_chat_models('openai')[0]!.id;

const id = (n: number) =>
	`00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const factory_id = id(100);
const backend = id(200);
const frontend = id(201);
const team_room = id(300);
const leads_room = id(301);

const member = (
	n: number,
	name: string,
	role: FactoryMember['role'],
	team_id: string | null,
): FactoryMember => ({
	id: id(n + 50),
	agent_id: id(n),
	name,
	instructions: 'Do it.',
	role,
	team_id,
	responsibilities: 'It.',
	model_id,
	allowed_tools: [],
	sandbox_image: null,
});

const head = member(1, 'Head', 'lead', null);
const bea = member(2, 'Bea', 'team_lead', backend);
const bob = member(3, 'Bob', 'member', backend);
const fay = member(4, 'Fay', 'team_lead', frontend);
const fred = member(5, 'Fred', 'member', frontend);

const factory: Factory = {
	id: factory_id,
	name: 'Shop',
	description: '',
	brief: null,
	conversation_prompt: null,
	turn_limit: null,
	listen: true,
	starter: null,
	teams: [
		{ id: backend, name: 'Backend', purpose: '', position: 0 },
		{ id: frontend, name: 'Frontend', purpose: '', position: 1 },
	],
	members: [head, bea, bob, fay, fred],
};

const team_index = (team_id: string | null) => {
	const at = factory.teams.findIndex((team) => team.id === team_id);

	return at < 0 ? null : at;
};

/** The factory as it is, as the Teams page would send it unchanged. */
const unchanged: FactoryTeamsInput = {
	reason: 'Nothing',
	teams: factory.teams.map(({ id: team_id, name, purpose }) => ({
		id: team_id,
		name,
		purpose,
	})),
	members: factory.members.map((each) => ({
		agent_id: each.agent_id,
		role: each.role,
		team: team_index(each.team_id),
	})),
};

beforeEach(() => {
	vi.clearAllMocks();
	vi.mocked(db_api.get_factory).mockResolvedValue(factory);
	vi.mocked(db_api.get_latest_change).mockResolvedValue(null);
	vi.mocked(db_api.list_factory_threads).mockResolvedValue([
		{
			id: team_room,
			factory_id,
			subject: 'Backend work',
			status: 'open',
			team_id: backend,
			created_at: '',
		},
		{
			id: leads_room,
			factory_id,
			subject: 'Plan',
			status: 'open',
			team_id: null,
			created_at: '',
		},
	]);
	vi.mocked(db_api.list_connection_models).mockResolvedValue([
		{
			id: 'connection',
			adapter: 'openai',
			created_at: '',
			models_checked_at: null,
			models_check_error: null,
			model_ids: [model_id],
		},
	]);
	vi.mocked(db_api.list_allowed_models).mockResolvedValue([]);
	vi.mocked(db_api.update_factory_teams).mockResolvedValue(true);
});

const sent = () => {
	const [, , , , input] = vi.mocked(db_api.enqueue_factory_message)
		.mock.calls[0]!;

	return {
		recipients: input.recipients.map((each) => each.agent_id),
		listeners: (input.listeners ?? []).map((each) => each.agent_id),
	};
};

test('@backend in the leads’ room reaches Backend’s team lead', async () => {
	vi.mocked(
		db_api.list_factory_thread_participants,
	).mockResolvedValue([head.agent_id, bea.agent_id, fay.agent_id]);

	await send_factory_message(db, 't', factory_id, leads_room, {
		content: '@backend can you take the API?',
		recipient_agent_ids: [head.agent_id],
		idempotency_key: 'k1',
	});

	expect(sent()).toEqual({
		recipients: [head.agent_id, bea.agent_id],
		listeners: [fay.agent_id],
	});
});

test('a message in a team’s room wakes no listener of another team', async () => {
	// Fay, Frontend's lead, was asked into the room once.
	vi.mocked(
		db_api.list_factory_thread_participants,
	).mockResolvedValue([
		bea.agent_id,
		bob.agent_id,
		fay.agent_id,
		head.agent_id,
	]);

	await send_factory_message(db, 't', factory_id, team_room, {
		content: 'Ship the endpoint.',
		recipient_agent_ids: [bob.agent_id],
		idempotency_key: 'k2',
	});

	expect(sent()).toEqual({
		recipients: [bob.agent_id],
		listeners: [bea.agent_id],
	});
});

test('the user may address anyone from a team’s room', async () => {
	vi.mocked(
		db_api.list_factory_thread_participants,
	).mockResolvedValue([]);

	await send_factory_message(db, 't', factory_id, team_room, {
		content: '@fred and @lead',
		recipient_agent_ids: [head.agent_id],
		idempotency_key: 'k3',
	});

	expect(sent().recipients).toEqual([
		head.agent_id,
		bea.agent_id,
		fred.agent_id,
	]);
});

test('an unchanged edit has no problems, and members are never removed', () => {
	expect(factory_teams_problems(factory, unchanged)).toEqual([]);
	expect(
		factory_teams_problems(factory, {
			...unchanged,
			members: unchanged.members.filter(
				(each) => each.agent_id !== fred.agent_id,
			),
		}),
	).toEqual(['Members are not removed here: keep Fred in a team.']);
});

test('the edit is checked against the team limits', () => {
	// Frontend loses its lead.
	expect(
		factory_teams_problems(factory, {
			...unchanged,
			members: unchanged.members.map((each) =>
				each.agent_id === fay.agent_id
					? { ...each, role: 'member' }
					: each,
			),
		}),
	).toContain(
		'Frontend needs a lead: make one of its members its lead.',
	);
	// A team the factory does not have.
	expect(
		factory_teams_problems(factory, {
			...unchanged,
			teams: [
				...unchanged.teams,
				{ id: id(999), name: 'Data', purpose: '' },
			],
		}),
	).toEqual(['A team in this edit is not one of the factory’s.']);
	// The factory lead in a team, and a member in none.
	expect(
		factory_teams_problems(factory, {
			...unchanged,
			members: unchanged.members.map((each) =>
				each.agent_id === bob.agent_id
					? { ...each, team: null }
					: each,
			),
		}),
	).toEqual([
		'Each member needs one of the teams, and the factory lead none.',
	]);
	// A new member with the name of one there already.
	expect(
		factory_teams_problems(factory, {
			...unchanged,
			members: [
				...unchanged.members,
				{
					agent_id: null,
					role: 'member',
					team: 1,
					name: 'bob',
					instructions: 'Test.',
					responsibilities: 'Tests.',
					model_id,
					allowed_tools: [],
				},
			],
		}),
	).toContain('Give each member a different name.');
});

test('a new team with its lead is saved as one edit with the reason', async () => {
	await edit_factory_teams(db, 't', factory_id, {
		...unchanged,
		reason: ' Added Data ',
		teams: [
			...unchanged.teams,
			{ id: null, name: ' Data ', purpose: 'Stores.' },
		],
		members: [
			...unchanged.members,
			{
				agent_id: null,
				role: 'team_lead',
				team: 2,
				name: 'Dee',
				instructions: 'Lead data.',
				responsibilities: 'Data.',
				model_id,
				allowed_tools: ['shell', 'shell'],
			},
		],
	});

	const [, , , edit, by] = vi.mocked(db_api.update_factory_teams).mock
		.calls[0]!;

	expect(edit.teams[2]).toEqual({
		id: null,
		name: 'Data',
		purpose: 'Stores.',
	});
	expect(edit.members[5]).toMatchObject({
		agent_id: null,
		role: 'team_lead',
		team: 2,
		agent: { name: 'Dee', instructions: 'Lead data.' },
		allowed_tools: ['shell'],
	});
	expect(by?.reason).toBe('Added Data');
});

test('a refused edit is not saved', async () => {
	await expect(
		edit_factory_teams(db, 't', factory_id, {
			...unchanged,
			teams: [
				...unchanged.teams,
				...['A', 'B', 'C'].map((name) => ({
					id: null,
					name,
					purpose: '',
				})),
			],
		}),
	).rejects.toThrow('from 1 to 4 teams');
	expect(db_api.update_factory_teams).not.toHaveBeenCalled();
});
