import * as db_api from '@werkerai/db';
import type {
	FactoryPreset,
	FactoryStarter,
	FactoryStarterMember,
	TenantModel,
	TenantModels,
} from '@werkerai/domain';
import { beforeEach, expect, test, vi } from 'vitest';
import * as connections from '../connections.ts';
import { apply_change, read_change } from './changes.ts';
import { create_starter, edit_starter_team } from './team.ts';

vi.mock('@werkerai/db', async (original) => ({
	...(await original<typeof import('@werkerai/db')>()),
	get_change: vi.fn(),
	get_factory_starter: vi.fn(),
	get_latest_change: vi.fn(),
	take_preset_proposal: vi.fn(),
	insert_factory_starter: vi.fn(),
	list_factory_presets: vi.fn(),
	update_factory_starter_content: vi.fn(),
	upsert_factory_preset: vi.fn(),
}));

vi.mock('../connections.ts', async (original) => ({
	...(await original<typeof import('../connections.ts')>()),
	list_tenant_tools: vi.fn(),
}));

// SAFETY: @werkerai/db is mocked, so db is only handed on, never used.
const db = {} as db_api.Db;
const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;

const model = (model_id: string): TenantModel => ({
	id: model_id,
	label: model_id,
	adapter: 'openai',
	connection_id: `c-${model_id}`,
	available: true,
	allowed: true,
});

const get_models = (): Promise<TenantModels> =>
	Promise.resolve({
		checks: [],
		models: [model('a/one')],
		restricted: false,
	});

const preset = (role: FactoryPreset['role']): FactoryPreset => ({
	role,
	name: role === 'lead' ? 'Lead' : 'Specialist',
	instructions: 'Do it.',
	responsibilities: 'It.',
	model_id: null,
	allowed_tools: null,
	customised: false,
});

const member = (
	name: string,
	role: 'lead' | 'member' = 'member',
): FactoryStarterMember => ({
	role,
	name,
	instructions: 'Do it.',
	responsibilities: 'It.',
	model_id: 'a/one',
	allowed_tools: [],
});

const starter: FactoryStarter = {
	id: id(1),
	name: 'Docs team',
	description: '',
	teams: [{ name: 'Team', purpose: '' }],
	members: [member('Lead', 'lead'), member('Writer')],
	conversation_prompt: null,
	turn_limit: null,
	listen: true,
	updated_at: '2026-11-27 10:00:00+00',
};

beforeEach(() => {
	vi.clearAllMocks();
	vi.mocked(db_api.list_factory_presets).mockResolvedValue([
		preset('lead'),
		preset('member'),
	]);
	vi.mocked(db_api.get_factory_starter).mockResolvedValue(starter);
	vi.mocked(db_api.update_factory_starter_content).mockResolvedValue(
		true,
	);
	vi.mocked(connections.list_tenant_tools).mockResolvedValue({
		tools: ['shell'],
		labels: [],
		abilities: [],
	});
});

test('a new team starts as a lead and a specialist from the presets', async () => {
	vi.mocked(db_api.insert_factory_starter).mockResolvedValue(id(2));

	await expect(
		create_starter(
			db,
			't',
			{ name: ' ', description: '' },
			get_models,
		),
	).rejects.toThrow('A team needs a name.');
	expect(
		await create_starter(
			db,
			't',
			{ name: 'Release notes', description: ' Notes. ' },
			get_models,
		),
	).toEqual({ id: id(2), name: 'Release notes' });

	const [, , input, by] = vi.mocked(db_api.insert_factory_starter)
		.mock.calls[0]!;

	expect(input.description).toBe('Notes.');
	expect(input.content.members).toMatchObject([
		{
			role: 'lead',
			name: 'Lead',
			model_id: 'a/one',
			allowed_tools: [],
		},
		{
			role: 'member',
			name: 'Specialist',
			allowed_tools: ['shell'],
		},
	]);
	expect(by?.reason).toBe('Created from the role presets');
});

test('the team is checked against the starter rules before it is saved', async () => {
	const edit = (members: FactoryStarterMember[]) =>
		edit_starter_team(
			db,
			't',
			id(1),
			{
				teams: starter.teams,
				members,
				updated_at: starter.updated_at,
				reason: 'Added Tester',
			},
			get_models,
		);

	await expect(edit([member('Lead', 'lead')])).rejects.toThrow(
		'one lead and at least one member',
	);
	await expect(
		edit([
			member('Lead', 'lead'),
			member('Writer'),
			member('writer'),
		]),
	).rejects.toThrow('different name');
	await expect(
		edit([
			member('Lead', 'lead'),
			{ ...member('Tester'), allowed_tools: ['root'] },
		]),
	).rejects.toThrow();
	expect(
		db_api.update_factory_starter_content,
	).not.toHaveBeenCalled();

	await edit([
		member('Lead', 'lead'),
		member('Writer'),
		member('Tester'),
	]);

	const call = vi.mocked(db_api.update_factory_starter_content).mock
		.calls[0]!;

	expect(call[3].members).toHaveLength(3);
	expect(call[4]?.reason).toBe('Added Tester');
	expect(call[5]).toBe(starter.updated_at);
});

test('a starter’s teams are saved with each member’s team and role', async () => {
	const teams = [
		{ name: ' Backend ', purpose: 'APIs.' },
		{ name: 'Frontend', purpose: '' },
	];

	const edit = (members: FactoryStarterMember[]) =>
		edit_starter_team(
			db,
			't',
			id(1),
			{
				teams,
				members,
				updated_at: starter.updated_at,
				reason: 'Split in two',
			},
			get_models,
		);

	// With two teams each needs its own lead.
	await expect(
		edit([
			member('Lead', 'lead'),
			{ ...member('Bea'), team: 'Backend' },
			{ ...member('Fay'), role: 'team_lead', team: 'Frontend' },
		]),
	).rejects.toThrow('Backend needs a lead');
	expect(
		db_api.update_factory_starter_content,
	).not.toHaveBeenCalled();

	await edit([
		{ ...member('Lead', 'lead'), team: 'Backend' },
		{ ...member('Bea'), role: 'team_lead', team: 'Backend ' },
		{ ...member('Fay'), role: 'team_lead', team: 'Frontend' },
	]);

	const [, , , content] = vi.mocked(
		db_api.update_factory_starter_content,
	).mock.calls[0]!;

	expect(content.teams).toEqual([
		{ name: 'Backend', purpose: 'APIs.' },
		{ name: 'Frontend', purpose: '' },
	]);
	expect(
		content.members.map(({ name, role, team }) => ({
			name,
			role,
			team,
		})),
	).toEqual([
		{ name: 'Lead', role: 'lead', team: undefined },
		{ name: 'Bea', role: 'team_lead', team: 'Backend' },
		{ name: 'Fay', role: 'team_lead', team: 'Frontend' },
	]);
});

test('a team written since the page read it is not overwritten', async () => {
	vi.mocked(db_api.update_factory_starter_content).mockResolvedValue(
		false,
	);

	await expect(
		edit_starter_team(
			db,
			't',
			id(1),
			{
				teams: starter.teams,
				members: starter.members,
				updated_at: 'earlier',
				reason: 'Moved Writer',
			},
			get_models,
		),
	).rejects.toThrow('changed while you edited it');
});

const proposal_row = (instructions: string) => ({
	id: id(5),
	target: { kind: 'presets' } as const,
	name: 'Role presets',
	auto_apply: false,
	run_id: id(6),
	request: 'Write tests first',
	status: 'proposed' as const,
	proposal: {
		content: {
			teams: [{ name: 'Team', purpose: '' }],
			members: [
				{ ...member('Lead', 'lead'), instructions: 'Do it.' },
				{
					...member('Specialist'),
					instructions,
					allowed_tools: ['shell'],
				},
			],
			conversation_prompt: null,
			turn_limit: null,
			listen: true,
		},
		summary: 'Tests first.',
	},
	stale: false,
	error: null,
	requested_by: 'me',
	created_at: '2026-11-27',
	base: {
		teams: [{ name: 'Team', purpose: '' }],
		members: [
			{ ...member('Lead', 'lead'), allowed_tools: [] },
			{ ...member('Specialist'), allowed_tools: ['shell'] },
		],
		conversation_prompt: null,
		turn_limit: null,
		listen: true,
	},
});

test('a presets proposal is shown as a diff, and stale once the presets change', async () => {
	vi.mocked(db_api.get_latest_change).mockResolvedValue(
		proposal_row('Write tests first.'),
	);

	const state = await read_change(
		db,
		't',
		{ kind: 'presets' },
		get_models,
	);

	expect(state.change?.stale).toBe(false);
	expect(state.change?.changes).toMatchObject([
		{ field: 'instructions', after: 'Write tests first.' },
	]);

	vi.mocked(db_api.list_factory_presets).mockResolvedValue([
		preset('lead'),
		{ ...preset('member'), name: 'Renamed', customised: true },
	]);

	expect(
		(await read_change(db, 't', { kind: 'presets' }, get_models))
			.change?.stale,
	).toBe(true);
});

test('applying a presets proposal writes only the preset it changes, with the request', async () => {
	vi.mocked(db_api.get_change).mockResolvedValue(
		proposal_row('Write tests first.'),
	);
	vi.mocked(db_api.take_preset_proposal).mockResolvedValue({
		proposal: proposal_row('Write tests first.').proposal,
		run_id: id(6),
		request: 'Write tests first',
	});

	expect(await apply_change(db, 't', id(5), get_models)).toEqual({
		target: { kind: 'presets' },
		name: 'Role presets',
	});

	const [, , role, input, by] = vi.mocked(
		db_api.upsert_factory_preset,
	).mock.calls[0]!;

	expect(role).toBe('member');
	expect(input).toMatchObject({
		instructions: 'Write tests first.',
		allowed_tools: ['shell'],
	});
	expect(by).toMatchObject({
		reason: 'Write tests first',
		run_id: id(6),
	});
	expect(db_api.upsert_factory_preset).toHaveBeenCalledOnce();
});
