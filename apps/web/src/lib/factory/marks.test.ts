import { expect, test } from 'vitest';
import { member_marks, tones } from './marks.ts';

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
