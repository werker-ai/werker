import * as db_api from '@werkerai/db';
import type { FactoryStarter } from '@werkerai/domain';
import { factory_fit_request } from '@werkerai/domain';
import { beforeEach, expect, test, vi } from 'vitest';
import { usable_model_ids } from '../../factory-model.ts';
import {
	created_team,
	factory_created,
	factory_creation,
} from './factory.ts';
import type { RunScope } from '../scope.ts';

vi.mock('@werkerai/db', async (original) => ({
	...(await original<typeof import('@werkerai/db')>()),
	get_factory_starter: vi.fn(),
	get_default_starter: vi.fn(),
	get_run_factory: vi.fn(async () => null),
	insert_factory: vi.fn(async () => 'factory'),
	queue_change: vi.fn(async () => ({
		change_id: 'change',
		run_id: 'fit-run',
		name: 'Briefings',
	})),
	record_audit_event: vi.fn(async () => {}),
}));

vi.mock('../../factory-model.ts', () => ({
	usable_model_ids: vi.fn(),
}));

// SAFETY: @werkerai/db is mocked, so db is only handed on, never used.
const scope = {
	db: {},
	workspace_id: 'workspace',
	run_id: '00000000-0000-4000-8000-000000000001',
} as RunScope;

const starter: FactoryStarter = {
	id: 'starter',
	name: 'Briefings',
	description: 'Weekly competitor briefings.',
	updated_at: '2026-11-01T00:00:00Z',
	conversation_prompt: 'Keep it short.',
	turn_limit: 6,
	listen: false,
	teams: [{ name: 'Team', purpose: '' }],
	members: [
		{
			role: 'lead',
			name: 'Editor',
			instructions: 'Plan it.',
			responsibilities: 'Plans.',
			model_id: 'anthropic/sol',
			allowed_tools: [],
		},
		{
			role: 'member',
			name: 'Writer',
			instructions: 'Write it.',
			responsibilities: 'Drafts.',
			model_id: 'gone/model',
			allowed_tools: ['shell', 'classify'],
			team: 'Team',
		},
	],
	is_default: false,
};

const default_team: FactoryStarter = {
	...starter,
	id: 'default',
	name: 'New members',
	conversation_prompt: null,
	turn_limit: null,
	listen: true,
	members: [
		{
			role: 'lead',
			name: 'Factory lead',
			instructions: 'Coordinate.',
			responsibilities: 'Leads.',
			model_id: '',
			allowed_tools: [],
		},
		{
			role: 'member',
			name: 'Unassigned specialist',
			instructions: 'Carry it out.',
			responsibilities: 'Does the work.',
			model_id: '',
			allowed_tools: ['shell', 'classify'],
		},
	],
	is_default: true,
};

const picked = {
	model_id: 'openai/luna',
	instructions:
		'A team for weekly briefings: a writing team and a review team.',
	picks: {
		connections: [],
		agents: [],
		workflows: [],
		project: null,
		starter: { id: 'starter', name: 'Briefings' },
		kind: null,
		now: false,
		schedule: null,
	},
};

beforeEach(() => {
	vi.clearAllMocks();
	vi.mocked(db_api.get_default_starter).mockResolvedValue(
		default_team,
	);
	vi.mocked(usable_model_ids).mockResolvedValue([
		'anthropic/sol',
		'openai/luna',
	]);
});

test('a picked starter gives the team, its room settings and itself', async () => {
	vi.mocked(db_api.get_factory_starter).mockResolvedValue(starter);

	const team = await created_team(scope, picked, ['shell']);

	expect(db_api.get_factory_starter).toHaveBeenCalledWith(
		scope.db,
		'workspace',
		'starter',
	);
	expect(team).toEqual({
		members: [
			{
				agent: { name: 'Editor', instructions: 'Plan it.' },
				role: 'lead',
				team: 0,
				responsibilities: 'Plans.',
				model_id: 'anthropic/sol',
				allowed_tools: [],
			},
			{
				agent: { name: 'Writer', instructions: 'Write it.' },
				role: 'member',
				team: 0,
				responsibilities: 'Drafts.',
				// A model the workspace no longer offers becomes the run's.
				model_id: 'openai/luna',
				// A tool the workspace does not have is dropped.
				allowed_tools: ['shell'],
			},
		],
		teams: [{ name: 'Team', purpose: '' }],
		settings: {
			conversation_prompt: 'Keep it short.',
			turn_limit: 6,
			listen: false,
		},
		starter_id: 'starter',
		starter: { id: 'starter', name: 'Briefings' },
	});
	expect(db_api.get_default_starter).not.toHaveBeenCalled();
});

test('a picked starter with teams gives them, and each member its team', async () => {
	vi.mocked(db_api.get_factory_starter).mockResolvedValue({
		...starter,
		teams: [
			{ name: 'Research', purpose: 'Finds the facts.' },
			{ name: 'Writing', purpose: 'Writes them up.' },
		],
		members: [
			starter.members[0]!,
			{ ...starter.members[1]!, role: 'team_lead', team: 'Research' },
			{ ...starter.members[1]!, name: 'Scribe', team: 'Writing' },
			{
				...starter.members[1]!,
				name: 'Scribe Lead',
				role: 'team_lead',
				team: 'Writing',
			},
		],
	});

	const team = await created_team(scope, picked, ['shell']);

	expect(team.teams).toEqual([
		{ name: 'Research', purpose: 'Finds the facts.' },
		{ name: 'Writing', purpose: 'Writes them up.' },
	]);
	expect(
		team.members.map(({ role, team: index }) => [role, index]),
	).toEqual([
		['lead', 0],
		['team_lead', 0],
		['member', 1],
		['team_lead', 1],
	]);
});

test('without a starter, or one deleted since, the default team, unlinked', async () => {
	vi.mocked(db_api.get_factory_starter).mockResolvedValue(undefined);

	const starting = {
		members: [
			{
				agent: { name: 'Factory lead', instructions: 'Coordinate.' },
				role: 'lead',
				team: 0,
				responsibilities: 'Leads.',
				// The default's members have no model: the run's is used.
				model_id: 'openai/luna',
				allowed_tools: [],
			},
			{
				agent: {
					name: 'Unassigned specialist',
					instructions: 'Carry it out.',
				},
				role: 'member',
				team: 0,
				responsibilities: 'Does the work.',
				model_id: 'openai/luna',
				allowed_tools: ['shell'],
			},
		],
		teams: [{ name: 'Team', purpose: '' }],
		settings: {
			conversation_prompt: null,
			turn_limit: null,
			listen: true,
		},
	};

	expect(await created_team(scope, picked, ['shell'])).toEqual(
		starting,
	);
	expect(
		await created_team(
			scope,
			{ model_id: 'openai/luna', picks: null, instructions: '' },
			['shell'],
		),
	).toEqual(starting);
	expect(db_api.get_factory_starter).toHaveBeenCalledOnce();
	expect(db_api.get_default_starter).toHaveBeenCalledTimes(2);
});

test('a factory made from a starter says so in the audit log', () => {
	expect(
		factory_created(
			'run-12345678',
			{ id: 'factory', name: 'Briefings' },
			{ id: 'starter', name: 'Briefings starter' },
		),
	).toMatchObject({
		message:
			'Created factory Briefings from a description and the starter Briefings starter.',
		data: {
			created: true,
			from: 'description',
			starter_id: 'starter',
		},
	});
	expect(
		factory_created('run-12345678', {
			id: 'factory',
			name: 'Briefings',
		}).message,
	).toBe('Created factory Briefings from a description.');
});

const brief = { done: [], assumed: [] };

const writer = {
	...picked,
	team_writer: {
		connection_id: 'connection',
		model_id: 'openai/luna',
	},
};

test('a factory from a picked starter is saved with its team and queues no fit', async () => {
	vi.mocked(db_api.get_factory_starter).mockResolvedValue(starter);

	await factory_creation(scope, writer, ['shell'], () => {}).create({
		name: 'Weekly briefings',
		description: 'Write the briefing.',
		brief,
	});

	expect(db_api.insert_factory).toHaveBeenCalledExactlyOnceWith(
		scope.db,
		'workspace',
		expect.objectContaining({
			name: 'Weekly briefings',
			description: 'Write the briefing.',
			brief,
			starter_id: 'starter',
			settings: {
				conversation_prompt: 'Keep it short.',
				turn_limit: 6,
				listen: false,
			},
		}),
	);
	expect(db_api.queue_change).not.toHaveBeenCalled();
});

test('a factory without a starter queues the change that fits its team to the brief', async () => {
	await factory_creation(
		scope,
		{ ...writer, picks: null },
		['shell'],
		() => {},
	).create({ name: 'Briefings', description: 'Write it.', brief });

	expect(db_api.queue_change).toHaveBeenCalledExactlyOnceWith(
		scope.db,
		'workspace',
		{ kind: 'factory', id: expect.any(String) },
		expect.objectContaining({
			request: `${factory_fit_request}\n\nWhat the person asked for, in their own words: A team for weekly briefings: a writing team and a review team.`,
			auto_apply: true,
			offered_tools: ['shell'],
			model: expect.objectContaining({
				model_id: writer.team_writer.model_id,
			}),
		}),
	);
	expect(db_api.insert_factory).toHaveBeenCalledWith(
		scope.db,
		'workspace',
		expect.not.objectContaining({ starter_id: expect.anything() }),
	);
});
