import {
	answers_text,
	question_problems,
	questions_text,
} from '@werkerai/rules';
import { expect, test } from 'vitest';

const sites = {
	label: 'Pricing pages',
	question: 'Which five competitor pricing pages should be checked?',
	example: 'https://example.com/pricing',
};

const rates = {
	label: 'Your rates',
	question: 'What are your current rates?',
	example: null,
};

test('details that can be shown have no problems', () => {
	expect(question_problems([sites, rates])).toEqual([]);
});

test('asking for nothing, too much, or the same thing twice is a problem', () => {
	expect(question_problems([])).toEqual([
		'Ask for at least one detail.',
	]);
	expect(
		question_problems(
			Array.from({ length: 6 }, (_, index) => ({
				...sites,
				label: `Thing ${index}`,
			})),
		),
	).toHaveLength(1);
	expect(question_problems([sites, sites])).toEqual([
		'Detail 2 repeats the label "Pricing pages".',
	]);
});

test('a detail needs a short label and a question', () => {
	expect(
		question_problems([{ label: '', question: '', example: null }]),
	).toEqual([
		'Detail 1 needs a label.',
		'Detail 1 needs a question.',
	]);
	expect(
		question_problems([{ ...sites, label: 'x'.repeat(61) }]),
	).toHaveLength(1);
});

test('what was asked and what was answered read as labelled lines', () => {
	expect(questions_text([sites, rates])).toBe(
		'Pricing pages: Which five competitor pricing pages should be checked?\nYour rates: What are your current rates?',
	);
	expect(
		answers_text([sites, rates], [' a.com, b.com ', '£50']),
	).toBe('Pricing pages: a.com, b.com\nYour rates: £50');
});

test('every question needs an answer', () => {
	expect(() => answers_text([sites, rates], ['a.com'])).toThrow(
		TypeError,
	);
	expect(() => answers_text([sites, rates], ['a.com', '  '])).toThrow(
		'Your rates: an answer is required.',
	);
});
