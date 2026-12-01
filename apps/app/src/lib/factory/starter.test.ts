import type { VersionChange } from '@werkerai/domain';
import { expect, test } from 'vitest';
import {
	change_groups,
	mark_for,
	outcome_figures,
	starter_marks,
} from './starter.ts';

const change = (
	member: string | null,
	field: string,
): VersionChange => ({
	part: member === null ? null : { kind: 'member', label: member },
	field,
	kind: 'changed',
	before: 'a',
	after: 'b',
	lines: null,
});

test('members get marks in their order, lead first', () => {
	const marks = starter_marks([
		{ name: 'Team Lead' },
		{ name: 'Reviewer' },
	]);

	expect(marks.map((mark) => mark.mark)).toEqual(['TL', 'RE']);
	expect(marks[0]?.tone.mark).toBe('bg-chart-1 text-background');
	expect(mark_for(marks, 'Reviewer')?.mark).toBe('RE');
	expect(mark_for(marks, null)).toBeUndefined();
});

test('a diff is split into room settings and each member, in order', () => {
	const groups = change_groups([
		change(null, 'turn_limit'),
		change('Reviewer', 'responsibilities'),
		change('Writer', 'name'),
		change('Reviewer', 'allowed_tools'),
	]);

	expect(
		groups.map((group) => [group.member, group.changes.length]),
	).toEqual([
		[null, 1],
		['Reviewer', 2],
		['Writer', 1],
	]);
});

test('outcome figures are rounded, and missing ones are null', () => {
	const outcomes = {
		factories: 2,
		finished: 3,
		done: 2,
		succeeded: 2 / 3,
		cost_typical: 0.42,
		complete: true,
		enough: true,
	};

	expect(outcome_figures(outcomes)).toEqual({
		percent: 67,
		cost: '$0.42',
	});
	expect(
		outcome_figures({
			...outcomes,
			succeeded: null,
			cost_typical: null,
		}),
	).toEqual({ percent: null, cost: null });
});
