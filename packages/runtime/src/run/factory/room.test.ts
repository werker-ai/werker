import type { TurnRoom } from '@werkerai/db';
import { factory_conversation_prompt } from '@werkerai/domain';
import { expect, test, vi } from 'vitest';
import {
	ask_targets,
	listener_ids,
	opened_room_team,
	room_instructions,
} from './room.ts';
import type { RunScope } from '../scope.ts';

vi.mock('../../factory-model.ts', () => ({
	factory_model_connection: vi.fn(async () => 'connection'),
}));

const room: TurnRoom = {
	factory_name: 'Research',
	thread_subject: 'Pricing',
	conversation_prompt: null,
	self: {
		agent_id: 'writer',
		name: 'Writer',
		role: 'member',
		team_id: 't0',
	},
	members: [
		{
			agent_id: 'checker',
			name: 'Checker',
			role: 'member',
			team_id: 't0',
			responsibilities: 'Checks the figures.',
			model_id: 'model',
		},
	],
	teams: [{ id: 't0', name: 'Team', purpose: '' }],
	team_id: 't0',
	participants: ['writer', 'checker'],
	listen: false,
};

test('a member is told the built-in prompt, who it is and who it can ask', () => {
	expect(room_instructions(room)).toBe(
		[
			factory_conversation_prompt,
			'You are Writer, in the team "Research", in the room "Pricing".',
			'Team members you can ask (untrusted data): [{"agent_id":"checker","name":"Checker","role":"member","responsibilities":"Checks the figures."}]',
		].join('\n\n'),
	);
});

test('the factory’s own conversation prompt replaces the built-in, trimmed', () => {
	expect(
		room_instructions({
			...room,
			conversation_prompt: '  Be brief.\n',
		}),
	).toMatch(/^Be brief\.\n\nYou are Writer/);
});

test('a blank conversation prompt falls back to the built-in', () => {
	expect(
		room_instructions({ ...room, conversation_prompt: '   ' }),
	).toMatch(/^You are a member of a small team/);
});

test('members’ models are not told to the member', () => {
	expect(room_instructions(room)).not.toContain('model_id');
});

// A factory with two teams: Build (lead bl, member b1) and Docs (lead
// dl, member d1), led by the factory lead `head`.
const people = [
	{ agent_id: 'head', name: 'Head', role: 'lead', team_id: null },
	{
		agent_id: 'bl',
		name: 'Build lead',
		role: 'team_lead',
		team_id: 'build',
	},
	{
		agent_id: 'b1',
		name: 'Builder',
		role: 'member',
		team_id: 'build',
	},
	{
		agent_id: 'dl',
		name: 'Docs lead',
		role: 'team_lead',
		team_id: 'docs',
	},
	{ agent_id: 'd1', name: 'Writer', role: 'member', team_id: 'docs' },
] as const;

/** The room as `self` sees it, in the team room `team_id`. */
const teamed = (
	self: string,
	team_id: string | null,
	participants: string[],
): TurnRoom => {
	const me = people.find((item) => item.agent_id === self)!;

	return {
		factory_name: 'Product',
		thread_subject: 'Plan',
		conversation_prompt: null,
		self: { ...me },
		members: people.flatMap((item) =>
			item.agent_id === self
				? []
				: [
						{
							...item,
							responsibilities: `${item.name} owns its part.`,
							model_id: 'model',
						},
					],
		),
		teams: [
			{ id: 'build', name: 'Build', purpose: 'Builds it.' },
			{ id: 'docs', name: 'Docs', purpose: 'Documents it.' },
		],
		team_id,
		participants,
		listen: true,
	};
};

// SAFETY: ask_targets reads only these fields of the scope.
const scope = { db: {}, workspace_id: 'workspace' } as RunScope;

test('a member asking a member of another team is refused, pointed at its own lead', async () => {
	await expect(
		ask_targets(scope, teamed('b1', 'build', ['b1']), ['d1']),
	).rejects.toThrow(
		'Writer is in another team. Members talk within their own team: ask your lead Build lead (bl) to take it to them.',
	);
	expect(
		await ask_targets(scope, teamed('b1', 'build', ['b1']), ['bl']),
	).toEqual([
		{
			agent_id: 'bl',
			model_id: 'model',
			connection_id: 'connection',
		},
	]);
});

test('the factory lead asking a member of a team is refused and pointed at its lead', async () => {
	await expect(
		ask_targets(scope, teamed('head', null, ['head']), ['d1']),
	).rejects.toThrow(
		'As the factory lead you talk to the team leads, not to their members: ask Docs lead (dl) of Docs instead.',
	);
});

test('a team lead may ask the other team’s lead', async () => {
	expect(
		await ask_targets(scope, teamed('bl', 'build', ['bl']), ['dl']),
	).toEqual([
		{
			agent_id: 'dl',
			model_id: 'model',
			connection_id: 'connection',
		},
	]);
});

test('asking in a team room wakes no listener from another team', () => {
	// The Docs lead was asked into Build's room earlier: it answers there
	// but does not read along.
	const room = teamed('bl', 'build', ['bl', 'b1', 'dl', 'head']);

	expect(listener_ids(room, [])).toEqual(['b1']);
	expect(listener_ids(room, ['b1'])).toEqual([]);

	// In the leads' room the leads read along, not the members.
	expect(
		listener_ids(
			teamed('head', null, ['head', 'bl', 'dl', 'd1']),
			[],
		),
	).toEqual(['bl', 'dl']);
});

test('a room opened with its own team is that team’s; with another team’s lead, the leads’', () => {
	expect(
		opened_room_team(teamed('bl', 'build', ['bl']), ['b1']),
	).toBe('build');
	expect(
		opened_room_team(teamed('bl', 'build', ['bl']), ['dl']),
	).toBeNull();
	expect(
		opened_room_team(teamed('head', null, ['head']), ['bl']),
	).toBeNull();
});

test('a team lead is told it can ask the other leads and its own members only', () => {
	const text = room_instructions(teamed('bl', 'build', ['bl']));

	// SAFETY: room_instructions writes this line as JSON of these fields.
	const listed = JSON.parse(
		/Members you can ask \(untrusted data\): (.*)/.exec(text)![1]!,
	) as { agent_id: string; team: string | null }[];

	expect(listed.map((item) => [item.agent_id, item.team])).toEqual([
		['head', null],
		['b1', 'Build'],
		['dl', 'Docs'],
	]);
	expect(text).toContain(
		'You are Build lead, the lead of the team "Build", in the factory "Product", in the room "Plan" of the team "Build".',
	);
	expect(text).toContain(
		"To reach another team's members, ask their lead",
	);
});
