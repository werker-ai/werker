import { expect, test } from 'vitest';
import { purpose, with_line } from './purpose.ts';

test('the first paragraph is the purpose; the rest goes under Brief', () => {
	expect(
		purpose(
			'Builds a to-do app.\n\nMembers:\n- Lead\n\n  \n\nScope: small.',
		),
	).toEqual({
		line: 'Builds a to-do app.',
		rest: 'Members:\n- Lead\n\nScope: small.',
	});
});

test('a one-paragraph or empty description has nothing more', () => {
	expect(purpose('Builds a to-do app.')).toEqual({
		line: 'Builds a to-do app.',
		rest: '',
	});
	expect(purpose('')).toEqual({ line: '', rest: '' });
});

test('changing the line keeps the rest of the description', () => {
	expect(with_line('Old.\n\nScope: small.', ' New. ')).toBe(
		'New.\n\nScope: small.',
	);
	expect(with_line('Old.\n\nScope: small.', '')).toBe(
		'Scope: small.',
	);
	expect(with_line('', 'New.')).toBe('New.');
});
