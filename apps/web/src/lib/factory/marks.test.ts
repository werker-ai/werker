import { expect, test } from 'vitest';
import {
	lead_tone,
	member_marks,
	room_tone,
	team_tone,
	tones,
} from './marks.ts';

const member = (agent_id: string, name: string) => ({
	agent_id,
	name,
});

test('a mark is the first letters of the first and last words', () => {
	const marks = member_marks([
		member('a', 'To-Do Team Lead'),
		member('b', 'SvelteKit Developer'),
		member('c', 'Quality Reviewer'),
	]);

	expect([...marks.values()].map((entry) => entry.mark)).toEqual([
		'TL',
		'SD',
		'QR',
	]);
});

test('colours follow member order, the lead first, and come round again', () => {
	const marks = member_marks(
		['Lead', 'One', 'Two', 'Three', 'Four', 'Five'].map(
			(name, index) => member(String(index), name),
		),
	);

	expect(marks.get('0')?.tone).toBe(tones[0]);
	expect(marks.get('4')?.tone).toBe(tones[4]);
	expect(marks.get('5')?.tone).toBe(tones[0]);
});

test('two members never share a mark', () => {
	const marks = member_marks([
		member('a', 'Site Designer'),
		member('b', 'Senior Developer'),
		member('c', 'Sd'),
	]);

	expect(marks.get('a')?.mark).toBe('SD');
	expect(marks.get('b')?.mark).toBe('SE');
	expect(new Set([...marks.values()].map((m) => m.mark)).size).toBe(
		3,
	);
});

test('a one-word name takes its first two letters, or a number when those are taken', () => {
	const marks = member_marks([
		member('a', 'reviewer'),
		member('b', 'Re'),
	]);

	expect(marks.get('a')?.mark).toBe('RE');
	expect(marks.get('b')?.mark).toBe('R2');
});

test('with two teams a member takes its team colour and the factory lead the primary', () => {
	const teams = [{ id: 'fe' }, { id: 'be' }];

	const marks = member_marks(
		[
			{
				agent_id: 'h',
				name: 'Factory Lead',
				role: 'lead',
				team_id: null,
			},
			{
				agent_id: 'f',
				name: 'Frontend Lead',
				role: 'team_lead',
				team_id: 'fe',
			},
			{
				agent_id: 'd',
				name: 'Storefront Dev',
				role: 'member',
				team_id: 'fe',
			},
			{
				agent_id: 'b',
				name: 'Backend Lead',
				role: 'team_lead',
				team_id: 'be',
			},
		],
		teams,
	);

	expect(marks.get('h')?.tone).toBe(lead_tone);
	expect(marks.get('f')?.tone).toBe(team_tone(0));
	expect(marks.get('d')?.tone).toBe(team_tone(0));
	expect(marks.get('b')?.tone).toBe(team_tone(1));
	expect(room_tone(teams, 'be')).toBe(tones[1]);
	expect(room_tone(teams, null)).toBe(lead_tone);
});

test('with one team the colours stay by member order', () => {
	const marks = member_marks(
		[
			{ agent_id: 'h', name: 'Lead', role: 'lead', team_id: null },
			{ agent_id: 'a', name: 'One', role: 'member', team_id: 't' },
		],
		[{ id: 't' }],
	);

	expect(marks.get('h')?.tone).toBe(tones[0]);
	expect(marks.get('a')?.tone).toBe(tones[1]);
});
