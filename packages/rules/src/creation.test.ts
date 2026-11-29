import {
	answers_text,
	is_email_address,
	most_questions,
	no_preference,
	question_problems,
	questions_text,
	recommended_answers,
	typed_answer_length,
	typed_answer_problem,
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

const inbox = {
	label: 'Email address',
	question: 'Which email address should receive the summary?',
	example: 'you@example.com',
	format: 'email' as const,
};

test('an email question offers only email addresses', () => {
	expect(question_problems([inbox])).toEqual([]);
	expect(
		question_problems([{ ...inbox, recommended: 'my work inbox' }]),
	).toEqual([
		'Question 1 asks for an email address, so offer only email addresses.',
	]);
});

test('an email address is something, an @ and a domain', () => {
	expect(is_email_address(' ana@example.com ')).toBe(true);
	expect(is_email_address('ana@example')).toBe(false);
	expect(is_email_address('ana example.com')).toBe(false);
	expect(is_email_address('a b@example.com')).toBe(false);
});

test('a typed answer is checked against its question', () => {
	expect(typed_answer_problem(inbox, '')).toBeNull();
	expect(typed_answer_problem(inbox, 'ana@example.com')).toBeNull();
	expect(typed_answer_problem(inbox, 'my inbox')).toBe(
		'Enter an email address, like name@example.com.',
	);
	expect(typed_answer_problem(rates, 'my inbox')).toBeNull();
	expect(
		typed_answer_problem(rates, 'x'.repeat(typed_answer_length + 1)),
	).toBe(`Keep the answer to ${typed_answer_length} characters.`);
});
