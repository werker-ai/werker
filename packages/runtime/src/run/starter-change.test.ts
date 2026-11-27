import type { StarterChangeSource } from '@werkerai/db';
import * as db_api from '@werkerai/db';
import type { FactoryStarterMember } from '@werkerai/domain';
import { beforeEach, expect, test, vi } from 'vitest';
import type { RunScope } from './scope.ts';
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

const source: StarterChangeSource = {
	target: 'starter',
	change_id: 'change',
	starter_id: 'starter',
	starter_name: 'Briefings',
	starter_description: 'Weekly competitor briefings.',
	request: 'Add a fact checker.',
	content: {
		teams: [{ name: 'Team', purpose: '' }],
		members: [member('lead', 'Editor'), member('member', 'Writer')],
		conversation_prompt: null,
		turn_limit: null,
		listen: true,
	},
	offered_models: ['openai/luna'],
	offered_tools: ['shell'],
	proposed: false,
};

// SAFETY: the store reads only these fields of the scope.
const scope = {
	db: {},
	tenant_id: 'tenant',
	run_id: 'run-12345678',
	run_attempts: 2,
} as RunScope;

const proposal = {
	content: {
		...source.content,
		members: [
			...source.content.members,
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
		content: source.content,
		offered_models: ['openai/luna'],
		offered_tools: ['shell'],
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
		'tenant',
		'run-12345678',
		2,
		proposal,
	);
	expect(db_api.record_audit_event).toHaveBeenCalledExactlyOnceWith(
		scope.db,
		'tenant',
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
		'This run does not change a starter.',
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
