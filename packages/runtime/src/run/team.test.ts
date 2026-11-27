import type { TeamSetupSource } from '@werkerai/db';
import * as db_api from '@werkerai/db';
import { beforeEach, expect, test, vi } from 'vitest';
import type { RunScope } from './scope.ts';
import {
	run_team,
	source_team,
	team_set_up,
	team_setup_failed,
	team_setup_store,
} from './team.ts';

vi.mock('@werkerai/db', async (original) => ({
	...(await original<typeof import('@werkerai/db')>()),
	load_team_setup: vi.fn(),
	apply_team_setup: vi.fn(),
	record_audit_event: vi.fn(async () => {}),
}));

const member = (
	role: 'lead' | 'member',
	name: string,
	allowed_tools: string[],
) => ({
	id: name,
	agent_id: `agent-${name}`,
	team_id: role === 'lead' ? null : 'team-1',
	name,
	instructions: `You are ${name}.`,
	role,
	responsibilities: `${name} owns its part.`,
	model_id: 'model',
	allowed_tools,
});

const source: TeamSetupSource = {
	factory_id: 'factory',
	factory_name: 'Briefings',
	brief: 'Write briefings.',
	work_brief: { done: ['Each briefing cites sources.'], assumed: [] },
	applied: false,
	members: [
		member('lead', 'Factory lead', ['shell']),
		member('member', 'Unassigned specialist', ['shell', 'classify']),
	],
	preset_tools: null,
	teams: [{ id: 'team-1', name: 'Team', purpose: '', position: 0 }],
};

// SAFETY: the store reads only these fields of the scope.
const scope = {
	db: {},
	tenant_id: 'tenant',
	run_id: 'run',
	run_attempts: 2,
} as RunScope;

const team = {
	lead: {
		name: 'Editor',
		responsibilities: 'Plans.',
		instructions: 'Lead.',
		tools: [],
	},
	specialists: [
		{
			name: 'Writer',
			responsibilities: 'Drafts.',
			instructions: 'Write.',
			tools: ['classify'],
		},
	],
};

beforeEach(() => {
	vi.clearAllMocks();
	vi.mocked(db_api.load_team_setup).mockResolvedValue(source);
});

test('only a team setup run has a team to write', () => {
	const settings = { sandbox_host: null };

	expect(
		run_team(scope, { team_setup: false }, [], settings),
	).toBeUndefined();
	expect(
		run_team(scope, { team_setup: true }, [], settings),
	).toBeDefined();
});

test('members may be given only the tools the tenant has in this run', async () => {
	// No sandbox: nobody may have the shell, whatever they had.
	const context = await team_setup_store(scope, [
		'classify',
	]).context();

	expect(context).toMatchObject({
		brief:
			'Write briefings.\n\nDone means:\n- Each briefing cites sources.',
		lead: { tools: [] },
		specialists: [{ tools: ['classify'] }],
		added_tools: ['classify'],
		min_specialists: 1,
		max_specialists: 4,
	});
});

test('the team is written as this attempt of the run, and recorded once', async () => {
	const store = team_setup_store(scope, []);

	vi.mocked(db_api.apply_team_setup).mockResolvedValueOnce(true);
	await store.save(team);
	expect(db_api.apply_team_setup).toHaveBeenCalledExactlyOnceWith(
		scope.db,
		'tenant',
		'run',
		2,
		team,
	);
	expect(db_api.record_audit_event).toHaveBeenCalledExactlyOnceWith(
		scope.db,
		'tenant',
		expect.objectContaining({
			action: 'factory.team_set_up',
			source: 'system',
		}),
	);

	// A retried run finds it written: nothing more is recorded.
	vi.mocked(db_api.apply_team_setup).mockResolvedValueOnce(false);
	await store.save(team);
	expect(db_api.record_audit_event).toHaveBeenCalledOnce();
});

test('a written team is read back as who each member is', async () => {
	const store = team_setup_store(scope, []);

	expect(await store.saved()).toBeNull();
	vi.mocked(db_api.load_team_setup).mockResolvedValue({
		...source,
		applied: true,
	});
	expect(await store.saved()).toBe(
		'- **Factory lead** (lead): Factory lead owns its part.\n- **Unassigned specialist**: Unassigned specialist owns its part.',
	);
});

test('the audit events name the factory and the run, as the system', () => {
	expect(team_set_up(source, 'run-12345678', team)).toEqual({
		action: 'factory.team_set_up',
		source: 'system',
		message:
			'Set up the team of Briefings from its brief: a lead and 1 specialist.',
		entities: [
			{
				type: 'factory',
				id: 'factory',
				label: 'Briefings',
				role: 'primary',
			},
			{ type: 'run', id: 'run-12345678', label: 'run-1234' },
		],
		data: { specialists: 1, members_before: 2 },
	});
	expect(
		team_setup_failed(source, 'run-12345678', 'model error'),
	).toMatchObject({
		action: 'factory.team_setup_failed',
		source: 'system',
		level: 'warning',
		data: { reason: 'model error' },
	});
});

const teamed_source: TeamSetupSource = {
	...source,
	applied: true,
	teams: [
		{
			id: 'team-1',
			name: 'Research',
			purpose: 'Finds.',
			position: 0,
		},
		{
			id: 'team-2',
			name: 'Writing',
			purpose: 'Writes.',
			position: 1,
		},
	],
	members: [
		member('lead', 'Head', []),
		{ ...member('member', 'Research lead', []), role: 'team_lead' },
		{ ...member('member', 'Researcher', []), team_id: 'team-1' },
		{
			...member('member', 'Writing lead', []),
			role: 'team_lead',
			team_id: 'team-2',
		},
	],
};

test('a team setup with teams is told them, and its audit names them', async () => {
	vi.mocked(db_api.load_team_setup).mockResolvedValue(teamed_source);

	const store = team_setup_store(scope, []);
	const context = await store.context();

	expect(context.teams).toEqual([
		{ name: 'Research', purpose: 'Finds.' },
		{ name: 'Writing', purpose: 'Writes.' },
	]);
	expect(context.specialists.map((seat) => seat.team)).toEqual([
		'Research',
		'Research',
		'Writing',
	]);

	const written = source_team(teamed_source)!;

	expect(
		team_set_up(teamed_source, 'run-12345678', written),
	).toMatchObject({
		message:
			'Set up the team of Briefings from its brief: a lead and 2 teams: Research (a lead and 1 member), Writing (a lead and 0 members).',
		data: { specialists: 3, members_before: 4, teams: 2 },
	});
	expect(await store.saved()).toBe(
		[
			'- **Head** (factory lead): Head owns its part.',
			'- **Research**: Finds.',
			'  - **Research lead** (team lead): Research lead owns its part.',
			'  - **Researcher**: Researcher owns its part.',
			'- **Writing**: Writes.',
			'  - **Writing lead** (team lead): Writing lead owns its part.',
		].join('\n'),
	);
});
