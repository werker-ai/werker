import type { StarterChangeSource } from '@werkerai/db';
import * as db_api from '@werkerai/db';
import type {
	Factory,
	FactoryStarterContent,
	FactoryStarterMember,
} from '@werkerai/domain';
import { beforeEach, expect, test, vi } from 'vitest';
import type { RunScope } from '../scope.ts';
import {
	run_starter_change,
	starter_change_failed,
	starter_change_proposed,
	starter_change_store,
} from './starter-change.ts';

vi.mock('@werkerai/db', async (original) => ({
	...(await original<typeof import('@werkerai/db')>()),
	load_starter_change: vi.fn(),
	save_starter_proposal: vi.fn(),
	apply_factory_change: vi.fn(),
	record_change_error: vi.fn(async () => {}),
	record_audit_event: vi.fn(async () => {}),
}));

const member = (
	role: FactoryStarterMember['role'],
	name: string,
	allowed_tools: string[] = [],
): FactoryStarterMember => ({
	role,
	name,
	instructions: `You are the ${name}.`,
	responsibilities: `${name} owns its part.`,
	model_id: 'openai/luna',
	allowed_tools,
	// Settled, a member names its team.
	...(role !== 'lead' && { team: 'Team' }),
});

const content: FactoryStarterContent = {
	teams: [{ name: 'Team', purpose: '' }],
	members: [member('lead', 'Editor'), member('member', 'Writer')],
	conversation_prompt: null,
	turn_limit: null,
	listen: true,
};

const source: StarterChangeSource = {
	target: 'starter',
	change_id: 'change',
	starter_id: 'starter',
	starter_name: 'Briefings',
	starter_description: 'Weekly competitor briefings.',
	request: 'Add a fact checker.',
	content,
	factory: null,
	auto_apply: false,
	offered_models: ['openai/luna'],
	offered_tools: ['shell'],
	proposed: false,
};

// SAFETY: the store reads only these fields of the scope.
const scope = {
	db: {},
	workspace_id: 'workspace',
	run_id: 'run-12345678',
	run_attempts: 2,
} as RunScope;

const proposal = {
	content: {
		...content,
		members: [
			...content.members,
			member('member', 'Fact checker', ['shell']),
		],
	},
	summary: 'Added a fact checker.',
};

beforeEach(() => {
	vi.clearAllMocks();
	vi.mocked(db_api.load_starter_change).mockResolvedValue(source);
});

test('only a starter change run has a starter to change', () => {
	expect(
		run_starter_change(scope, { starter_change: false }),
	).toBeUndefined();
	expect(
		run_starter_change(scope, { starter_change: true }),
	).toBeDefined();
});

test('the generator works from the request, the starter and what it may use', async () => {
	expect(await starter_change_store(scope).context()).toEqual({
		target: 'starter',
		starter_name: 'Briefings',
		starter_description: 'Weekly competitor briefings.',
		request: 'Add a fact checker.',
		content,
		offered_models: ['openai/luna'],
		offered_tools: ['shell'],
		images: [],
		fitting: false,
	});
});

test('the proposal is saved settled, as this attempt of the run, and recorded once', async () => {
	const store = starter_change_store(scope);

	vi.mocked(db_api.save_starter_proposal).mockResolvedValueOnce(true);
	await store.save(proposal);
	expect(
		db_api.save_starter_proposal,
	).toHaveBeenCalledExactlyOnceWith(
		scope.db,
		'workspace',
		'run-12345678',
		2,
		proposal,
	);
	expect(db_api.record_audit_event).toHaveBeenCalledExactlyOnceWith(
		scope.db,
		'workspace',
		expect.objectContaining({
			action: 'factory.starter_change_proposed',
		}),
	);
	expect(await store.saved()).toBe('Added a fact checker.');

	// A retried run finds it saved: nothing more is recorded.
	vi.mocked(db_api.save_starter_proposal).mockResolvedValueOnce(
		false,
	);
	await store.save(proposal);
	expect(db_api.record_audit_event).toHaveBeenCalledOnce();
});

test('a proposal saved by an earlier attempt is read back as saved', async () => {
	const store = starter_change_store(scope);

	expect(await store.saved()).toBeNull();
	vi.mocked(db_api.load_starter_change).mockResolvedValue({
		...source,
		proposed: true,
	});
	expect(await store.saved()).toBe(
		'Proposed a change to the starter Briefings, waiting to be applied or discarded.',
	);
});

test('a run whose request is gone says so', async () => {
	vi.mocked(db_api.load_starter_change).mockResolvedValue(undefined);
	await expect(starter_change_store(scope).context()).rejects.toThrow(
		'This run does not propose a change.',
	);
});

test('the audit events name the run and the starter, as the system', () => {
	expect(
		starter_change_proposed(source, 'run-12345678', proposal),
	).toEqual({
		action: 'factory.starter_change_proposed',
		source: 'system',
		message:
			'Proposed a change to the starter Briefings: Added a fact checker.',
		entities: [
			{ type: 'run', id: 'run-12345678', label: 'run-1234' },
		],
		data: {
			change_id: 'change',
			starter_id: 'starter',
			starter_name: 'Briefings',
			members_before: 2,
			members_after: 3,
		},
	});
	expect(
		starter_change_failed(source, 'run-12345678', 'model error'),
	).toMatchObject({
		action: 'factory.starter_change_failed',
		source: 'system',
		level: 'warning',
		data: { starter_id: 'starter', reason: 'model error' },
	});
});

const factory: Factory = {
	id: 'factory-1',
	name: 'Shop',
	description: 'Builds a shop.',
	brief: { done: ['It takes orders.'], assumed: [] },
	conversation_prompt: null,
	turn_limit: null,
	listen: true,
	starter: null,
	teams: [{ id: 'team-1', name: 'Team', purpose: '', position: 0 }],
	members: [
		{
			id: 'm1',
			agent_id: 'agent-lead',
			name: 'Factory lead',
			instructions: 'Coordinate.',
			role: 'lead',
			team_id: null,
			responsibilities: 'Leads.',
			model_id: 'openai/luna',
			allowed_tools: [],
		},
		{
			id: 'm2',
			agent_id: 'agent-member',
			name: 'Unassigned specialist',
			instructions: 'Do the work.',
			role: 'member',
			team_id: 'team-1',
			responsibilities: 'Works.',
			model_id: 'openai/luna',
			allowed_tools: ['shell'],
		},
	],
};

const fitting: StarterChangeSource = {
	...source,
	target: 'factory',
	starter_id: '',
	starter_name: 'Shop',
	starter_description: 'Builds a shop.',
	request: 'Fit this team to the brief.',
	content: null,
	factory,
	auto_apply: true,
};

const fitted = {
	content: {
		teams: [{ name: 'Team', purpose: '' }],
		members: [
			{ ...member('lead', 'Shop lead'), sandbox_image: null },
			{
				...member('member', 'Order builder', ['shell']),
				sandbox_image: null,
			},
		],
		conversation_prompt: null,
		turn_limit: null,
		listen: true,
	},
	summary: 'Gave the team roles for the shop.',
};

test('a factory change reads the factory’s team and its brief', async () => {
	vi.mocked(db_api.load_starter_change).mockResolvedValue(fitting);

	const context = await starter_change_store(scope).context();

	expect(context.target).toBe('factory');
	expect(context.fitting).toBe(true);
	expect(context.starter_description).toBe(
		'Builds a shop.\n\nDone means:\n- It takes orders.',
	);
	expect(context.content.members.map((item) => item.name)).toEqual([
		'Factory lead',
		'Unassigned specialist',
	]);
});

test('a new factory’s fitted team is applied as soon as it is saved, to the members it has', async () => {
	vi.mocked(db_api.load_starter_change).mockResolvedValue(fitting);
	vi.mocked(db_api.save_starter_proposal).mockResolvedValueOnce(true);
	vi.mocked(db_api.apply_factory_change).mockResolvedValueOnce({
		factory_id: 'factory-1',
		factory_name: 'Shop',
	});

	await starter_change_store(scope).save(fitted);

	expect(db_api.apply_factory_change).toHaveBeenCalledExactlyOnceWith(
		scope.db,
		'workspace',
		'change',
		expect.objectContaining({
			removed: [],
			members: [
				expect.objectContaining({
					agent_id: 'agent-lead',
					name: 'Shop lead',
					team: null,
				}),
				expect.objectContaining({
					agent_id: 'agent-member',
					name: 'Order builder',
					team: 0,
				}),
			],
		}),
		expect.objectContaining({
			source: 'system',
			run_id: scope.run_id,
		}),
	);
	expect(db_api.record_audit_event).toHaveBeenLastCalledWith(
		scope.db,
		'workspace',
		expect.objectContaining({ action: 'factory.starter_changed' }),
	);
});

test('a fitted team that cannot be applied keeps why, and waits for a person', async () => {
	vi.mocked(db_api.load_starter_change).mockResolvedValue(fitting);
	vi.mocked(db_api.save_starter_proposal).mockResolvedValueOnce(true);
	vi.mocked(db_api.apply_factory_change).mockRejectedValueOnce(
		new TypeError('This team has work in progress.'),
	);

	await starter_change_store(scope).save(fitted);

	expect(db_api.record_change_error).toHaveBeenCalledWith(
		scope.db,
		'workspace',
		'change',
		'It could not be applied: This team has work in progress.',
	);
	expect(db_api.record_audit_event).toHaveBeenLastCalledWith(
		scope.db,
		'workspace',
		expect.objectContaining({
			action: 'factory.starter_change_failed',
			level: 'warning',
		}),
	);
});

test('a change asked for by a person is saved, never applied by itself', async () => {
	vi.mocked(db_api.load_starter_change).mockResolvedValue({
		...fitting,
		auto_apply: false,
	});
	vi.mocked(db_api.save_starter_proposal).mockResolvedValueOnce(true);

	await starter_change_store(scope).save(fitted);

	expect(db_api.save_starter_proposal).toHaveBeenCalledOnce();
	expect(db_api.apply_factory_change).not.toHaveBeenCalled();
});
