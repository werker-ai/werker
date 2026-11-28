import { expect, test } from 'vitest';
import { removal_refusal } from './removal.ts';

const one_team = {
	teams: [{ id: 't1', name: 'Team', purpose: '' }],
	members: [
		{ agent_id: 'lead', name: 'Lead', role: 'lead', team_id: null },
		{ agent_id: 'w', name: 'Writer', role: 'member', team_id: 't1' },
		{ agent_id: 'e', name: 'Editor', role: 'member', team_id: 't1' },
	],
} as const;

const two_teams = {
	teams: [
		{ id: 't1', name: 'Front', purpose: '' },
		{ id: 't2', name: 'Back', purpose: '' },
	],
	members: [
		{ agent_id: 'lead', name: 'Lead', role: 'lead', team_id: null },
		{
			agent_id: 'fl',
			name: 'Front lead',
			role: 'team_lead',
			team_id: 't1',
		},
		{ agent_id: 'f1', name: 'Styler', role: 'member', team_id: 't1' },
		{
			agent_id: 'bl',
			name: 'Back lead',
			role: 'team_lead',
			team_id: 't2',
		},
		{ agent_id: 'b1', name: 'Coder', role: 'member', team_id: 't2' },
		{ agent_id: 'b2', name: 'Tester', role: 'member', team_id: 't2' },
	],
} as const;

test('a member can be removed while its team still stands', () => {
	expect(removal_refusal(one_team, 'w')).toBeNull();
	expect(removal_refusal(two_teams, 'b2')).toBeNull();
});

test('a lead is not removed until another member leads', () => {
	expect(removal_refusal(one_team, 'lead')).toBe(
		'Lead leads the factory. Make another member the factory lead first.',
	);
	expect(removal_refusal(two_teams, 'fl')).toBe(
		'Front lead leads a team. Make another member its lead first.',
	);
});

test('a team keeps a member besides its lead, and only members are removed', () => {
	// With teams, a team may be its lead alone.
	expect(removal_refusal(two_teams, 'f1')).toBeNull();
	expect(
		removal_refusal(
			{ ...one_team, members: one_team.members.slice(0, 2) },
			'w',
		),
	).toMatch(/^Writer cannot be removed: /);
	expect(removal_refusal(one_team, 'nobody')).toBe(
		'That member is not in this factory.',
	);
});
