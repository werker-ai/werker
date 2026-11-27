import { expect, test } from 'vitest';
import {
	command_groups,
	field_schedule,
	mention_groups,
	no_picks,
	picked_chips,
	schedule_field,
	with_pick,
	with_schedule,
	without_chip,
} from './new-picks.ts';

const tavily = { id: 'c1', name: 'Tavily', search: true };
const github = { id: 'c2', name: 'GitHub', search: false };
const todo = { id: 'p1', name: 'todo app' };

const mentionable = {
	connections: [tavily, github],
	agents: [{ id: 'a1', name: 'Link Checker' }],
	workflows: [{ id: 'w1', name: 'Weekly report' }],
	projects: [todo],
};

test('the @ menu groups what the tenant has, with handles to type', () => {
	const groups = mention_groups(mentionable);

	expect(groups.map((group) => group.heading)).toEqual([
		'Connections',
		'Agents and workflows',
		'Projects',
	]);
	expect(groups[0]?.options.map((option) => option.hint)).toEqual([
		'Preferred for search',
		'Use it',
	]);
	expect(groups[1]?.options.map((option) => option.handle)).toEqual([
		'link-checker',
		'weekly-report',
	]);
	expect(groups[2]?.options[0]).toMatchObject({
		handle: 'todo-app',
		pick: { type: 'project', item: todo },
	});
});

test('a kind the tenant has nothing of, or the role may not use, has no group', () => {
	expect(
		mention_groups({
			...mentionable,
			connections: [],
			agents: [],
			workflows: [],
		}).map((group) => group.heading),
	).toEqual(['Projects']);
});

test('the / menu has the five commands', () => {
	expect(
		command_groups[0]?.options.map((option) => option.label),
	).toEqual(['/agent', '/workflow', '/factory', '/now', '/schedule']);
});

test('picks add up, once each, and one project replaces another', () => {
	let picks = with_pick(no_picks, {
		type: 'connection',
		item: tavily,
	});

	picks = with_pick(picks, { type: 'connection', item: tavily });
	picks = with_pick(picks, { type: 'connection', item: github });
	picks = with_pick(picks, { type: 'project', item: todo });
	picks = with_pick(picks, {
		type: 'project',
		item: { id: 'p2', name: 'notes' },
	});
	picks = with_pick(picks, { type: 'now' });

	expect(picks.connections).toEqual([tavily, github]);
	expect(picks.project?.id).toBe('p2');
	expect(picks.now).toBe(true);
});

test('a team takes no schedule: each of the two drops the other', () => {
	const daily = {
		every: 'day',
		hour: 9,
		minute: 0,
		weekday: 1,
	} as const;

	const scheduled = with_schedule(no_picks, daily);

	expect(
		with_pick(scheduled, { type: 'kind', kind: 'factory' }),
	).toMatchObject({ kind: 'factory', schedule: null });
	expect(
		with_pick(scheduled, { type: 'kind', kind: 'agent' }).schedule,
	).toEqual(daily);
	expect(
		with_schedule({ ...no_picks, kind: 'factory' }, daily).kind,
	).toBeNull();
	expect(with_pick(no_picks, { type: 'schedule' })).toBe(no_picks);
});

test('chips say what each pick means, and removing one takes only it back', () => {
	const picks = {
		connections: [tavily, github],
		agents: [{ id: 'a1', name: 'Link Checker' }],
		workflows: [],
		project: todo,
		kind: 'agent',
		now: true,
		schedule: { every: 'week', hour: 8, minute: 5, weekday: 3 },
	} as const;

	expect(picked_chips(picks).map((chip) => chip.label)).toEqual([
		'Prefer Tavily for search',
		'Use GitHub',
		'Reuse agent Link Checker',
		'Work in todo app',
		'Make an agent',
		'Start now, no questions',
		'Every Wednesday at 08:05',
	]);
	expect(picked_chips(no_picks)).toEqual([]);

	const less = without_chip(picks, 'connection-c1');

	expect(less.connections).toEqual([github]);
	expect(less.project).toEqual(todo);
	expect(without_chip(picks, 'project').project).toBeNull();
	expect(without_chip(picks, 'kind').kind).toBeNull();
	expect(without_chip(picks, 'now').now).toBe(false);
	expect(without_chip(picks, 'schedule').schedule).toBeNull();
});

test('a schedule goes through the form as one field and comes back', () => {
	const hourly = {
		every: 'hour',
		hour: 0,
		minute: 30,
		weekday: 1,
	} as const;

	expect(schedule_field(hourly)).toBe('hour:0:30:1');
	expect(field_schedule('hour:0:30:1')).toEqual(hourly);
	expect(field_schedule('week:18:15:5')).toEqual({
		every: 'week',
		hour: 18,
		minute: 15,
		weekday: 5,
	});
	expect(field_schedule('month:1:1:1')).toBeUndefined();
	expect(field_schedule(undefined)).toBeUndefined();
});
