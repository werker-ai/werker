import {
	answers_text,
	most_questions,
	no_preference,
	question_problems,
	questions_text,
	recommended_answers,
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
		'Ask at least one question.',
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
		'Question 2 repeats the label "Pricing pages".',
	]);
});

test('a detail needs a short label and a question', () => {
	expect(
		question_problems([{ label: '', question: '', example: null }]),
	).toEqual([
		'Question 1 needs a label.',
		'Question 1 needs a question.',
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

const depth = {
	label: 'Depth',
	question: 'How deep should it go?',
	example: null,
	recommended: 'Top-level pages',
	options: ['Every page'],
};

test('one round asks at most four questions', () => {
	expect(most_questions).toBe(4);
	expect(
		question_problems(
			Array.from({ length: 5 }, (_, index) => ({
				...depth,
				label: `Thing ${index}`,
			})),
		),
	).toEqual([
		'Ask at most 4 questions: only what changes the work and only the person can say.',
	]);
});

test('offered answers need a recommendation and no repeats', () => {
	expect(question_problems([depth])).toEqual([]);
	expect(
		question_problems([{ ...depth, recommended: null }]),
	).toEqual([
		'Question 1: say which answer you recommend in recommended.',
	]);
	expect(
		question_problems([{ ...depth, options: ['top-level pages'] }]),
	).toEqual(['Question 1 offers the same answer twice.']);
	expect(
		question_problems([
			{ ...depth, options: ['a', 'b', 'c', 'd', 'e'] },
		]),
	).toEqual(['Question 1: offer at most 4 other answers.']);
});

test('a recommendation is shown with what was asked', () => {
	expect(questions_text([depth])).toBe(
		'Depth: How deep should it go? (recommended: Top-level pages)',
	);
});

test('just do it now accepts each recommendation, or leaves the choice open', () => {
	expect(recommended_answers([depth, rates])).toEqual([
		'Top-level pages',
		no_preference,
	]);
});
