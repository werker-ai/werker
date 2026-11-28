import { expect, test } from 'vitest';
import {
	active_trigger,
	apply_pick,
	filter_groups,
	menu_option_limit,
	step_index,
	type MenuGroup,
} from './trigger-menu.ts';

const both = { mention: true, command: true };

test('@ at the start of a word opens a mention with what was typed', () => {
	expect(active_trigger('@', 1, both)).toEqual({
		kind: 'mention',
		start: 0,
		end: 1,
		query: '',
	});
	expect(active_trigger('add tags to @todo', 17, both)).toEqual({
		kind: 'mention',
		start: 12,
		end: 17,
		query: 'todo',
	});
	expect(active_trigger('ask (@sc', 8, both)?.query).toBe('sc');
	expect(active_trigger('line one\n@a', 11, both)?.query).toBe('a');
});

test('@ inside a word, such as an email address, opens nothing', () => {
	expect(active_trigger('mail me@example', 15, both)).toBeNull();
	expect(active_trigger('no trigger here', 5, both)).toBeNull();
	expect(active_trigger('@todo app', 9, both)).toBeNull();
});

test('the caret inside a mention gives the part before it and the whole word', () => {
	expect(active_trigger('use @todo-app now', 7, both)).toEqual({
		kind: 'mention',
		start: 4,
		end: 13,
		query: 'to',
	});
});

test('/ opens a command only at the start of the message', () => {
	expect(active_trigger('/no', 3, both)).toEqual({
		kind: 'command',
		start: 0,
		end: 3,
		query: 'no',
	});
	expect(active_trigger('  /', 3, both)?.kind).toBe('command');
	expect(active_trigger('see docs /now', 13, both)).toBeNull();
	expect(active_trigger('a/b', 3, both)).toBeNull();
	expect(active_trigger('first\n/now', 10, both)).toBeNull();
});

test('a composer without one of the menus never opens it', () => {
	expect(
		active_trigger('/now', 4, { mention: true, command: false }),
	).toBeNull();
	expect(
		active_trigger('@a', 2, { mention: false, command: true }),
	).toBeNull();
});

const groups: MenuGroup[] = [
	{
		heading: 'Connections',
		options: [
			{ id: 'c1', label: 'Tavily', handle: 'tavily' },
			{ id: 'c2', label: 'GitHub', handle: 'github' },
		],
	},
	{
		heading: 'Projects',
		options: [
			{ id: 'p1', label: 'Git notes', handle: 'git-notes' },
			{ id: 'p2', label: 'todo app', handle: 'todo-app' },
		],
	},
];

test('nothing typed offers every group as it is', () => {
	expect(filter_groups(groups, '')).toEqual(groups);
});

test('typing keeps what matches by handle or label, and drops empty groups', () => {
	expect(filter_groups(groups, 'TAV')).toEqual([
		{ heading: 'Connections', options: [groups[0]!.options[0]] },
	]);
	expect(
		filter_groups(groups, 'git').map((group) =>
			group.options.map((option) => option.id),
		),
	).toEqual([['c2'], ['p1']]);
	expect(filter_groups(groups, 'todo app')[0]?.options[0]?.id).toBe(
		'p2',
	);
	expect(filter_groups(groups, 'zzz')).toEqual([]);
});

test('what starts with the typed text comes before what only contains it', () => {
	const [group] = filter_groups(
		[
			{
				heading: 'Agents',
				options: [
					{ id: 'a', label: 'Web reader', handle: 'web-reader' },
					{ id: 'b', label: 'Reader', handle: 'reader' },
				],
			},
		],
		'read',
	);

	expect(group?.options.map((option) => option.id)).toEqual([
		'b',
		'a',
	]);
});

test('a long list is cut off across the groups', () => {
	const many = (heading: string) => ({
		heading,
		options: Array.from({ length: 30 }, (_, index) => ({
			id: `${heading}${index}`,
			label: `Item ${index}`,
			handle: `item-${index}`,
		})),
	});

	const shown = filter_groups([many('a'), many('b')], '');

	expect(
		shown.reduce((count, group) => count + group.options.length, 0),
	).toBe(menu_option_limit);
	expect(shown[1]?.options).toHaveLength(menu_option_limit - 30);
});

test('the arrow keys wrap round the list', () => {
	expect(step_index(0, 1, 3)).toBe(1);
	expect(step_index(2, 1, 3)).toBe(0);
	expect(step_index(0, -1, 3)).toBe(2);
	expect(step_index(0, 1, 0)).toBe(0);
});

test('picking a mention replaces the typed word and leaves one space', () => {
	expect(
		apply_pick(
			'add tags to @to',
			{ start: 12, end: 15 },
			'@todo-app',
		),
	).toEqual({ text: 'add tags to @todo-app ', caret: 22 });
	expect(
		apply_pick('use @to now', { start: 4, end: 7 }, '@todo-app'),
	).toEqual({ text: 'use @todo-app now', caret: 14 });
});

test('picking a command takes it out of the message', () => {
	expect(
		apply_pick('/now build it', { start: 0, end: 4 }, ''),
	).toEqual({ text: 'build it', caret: 0 });
	expect(apply_pick('/sta', { start: 0, end: 4 }, '')).toEqual({
		text: '',
		caret: 0,
	});
	expect(
		apply_pick('/now\nbuild it', { start: 0, end: 4 }, '').text,
	).toBe('\nbuild it');
});
