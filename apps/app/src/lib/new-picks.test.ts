import { expect, test } from 'vitest';
import {
	command_groups,
	field_schedule,
	mention_groups,
	no_picks,
	picked_chips,
	picked_handles,
	schedule_field,
	with_pick,
	with_schedule,
	without_chip,
} from './new-picks.ts';

const tavily = { id: 'c1', name: 'Tavily', search: true };
const github = { id: 'c2', name: 'GitHub', search: false };
const todo = { id: 'p1', name: 'todo app' };
const briefing = { id: 's1', name: 'Briefing team' };

const mentionable = {
	connections: [tavily, github],
	agents: [{ id: 'a1', name: 'Link Checker' }],
	workflows: [{ id: 'w1', name: 'Weekly report' }],
	projects: [todo],
	starters: [briefing],
};

test('the @ menu groups what the workspace has, with handles to type', () => {
	const groups = mention_groups(mentionable);

	expect(groups.map((group) => group.heading)).toEqual([
		'Connections',
		'Agents and workflows',
		'Starters',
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
		handle: 'briefing-team',
		hint: 'Make a team from this starter',
		pick: { type: 'starter', item: briefing },
	});
	expect(groups[3]?.options[0]).toMatchObject({
		handle: 'todo-app',
		pick: { type: 'project', item: todo },
	});
});

test('a kind the workspace has nothing of, or the role may not use, has no group', () => {
	expect(
		mention_groups({
			...mentionable,
			connections: [],
			agents: [],
			workflows: [],
			starters: [],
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

test('a starter makes a team: one at a time, and no schedule with it', () => {
	const daily = {
		every: 'day',
		hour: 9,
		minute: 0,
		weekday: 1,
	} as const;

	const picked = with_pick(with_schedule(no_picks, daily), {
		type: 'starter',
		item: briefing,
	});

	expect(picked).toMatchObject({ starter: briefing, schedule: null });
	expect(
		with_pick(picked, {
			type: 'starter',
			item: { id: 's2', name: 'Review team' },
		}).starter?.id,
	).toBe('s2');
	expect(with_schedule(picked, daily).starter).toBeNull();
	expect(picked_chips(picked)).toEqual([
		{ key: 'starter', label: 'Team from starter Briefing team' },
	]);
	expect(picked_handles(picked)).toEqual(['briefing-team']);
	expect(without_chip(picked, 'starter').starter).toBeNull();
});

test('chips say what each pick means, and removing one takes only it back', () => {
	const picks = {
		connections: [tavily, github],
		agents: [{ id: 'a1', name: 'Link Checker' }],
		workflows: [],
		project: todo,
		starter: null,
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
	expect(field_schedule('day:99:0:1')).toBeUndefined();
	expect(field_schedule('week:9:61:1')).toBeUndefined();
	expect(field_schedule('week:9:0:9')).toBeUndefined();
	expect(field_schedule(undefined)).toBeUndefined();
});

test('a starter of several teams shows its teams beside it', () => {
	const groups = mention_groups({
		...mentionable,
		starters: [
			{
				id: 's2',
				name: 'Shop',
				teams: ['Frontend', 'Backend', 'QA'],
			},
			{ ...briefing, teams: ['Team'] },
		],
	});

	const starters = groups
		.flatMap((group) => group.options)
		.filter((option) => option.pick.type === 'starter');

	expect(starters?.map((option) => option.hint)).toEqual([
		'Frontend · Backend · QA',
		'Make a team from this starter',
	]);
	expect(starters?.[0]?.pick).toEqual({
		type: 'starter',
		item: { id: 's2', name: 'Shop' },
	});
});
