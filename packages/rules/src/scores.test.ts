import { score_reasons } from '@werkerai/domain';
import { expect, test } from 'vitest';
import {
	score_questions,
	score_sampled,
	score_verdict,
} from './scores.ts';

const id = (index: number) =>
	`00000000-0000-4000-8000-${String(index).padStart(12, '0')}`;

const definition = id(999_999);

test('a sample is the same every time it is asked', () => {
	const first = score_sampled(id(1), definition, 40);

	for (let again = 0; again < 5; again++)
		expect(score_sampled(id(1), definition, 40)).toBe(first);
});

test('0% takes no run and 100% takes every run', () => {
	for (let run = 0; run < 50; run++) {
		expect(score_sampled(id(run), definition, 0)).toBe(false);
		expect(score_sampled(id(run), definition, 100)).toBe(true);
	}

	expect(score_sampled(id(1), definition, Number.NaN)).toBe(false);
	expect(score_sampled(id(1), definition, -5)).toBe(false);
});

test('a sample takes about its share of runs', () => {
	let taken = 0;

	for (let run = 0; run < 2000; run++)
		if (score_sampled(id(run), definition, 25)) taken++;

	// 25% of 2000 is 500; a fixed hash, so this is a fixed number.
	expect(taken).toBeGreaterThan(420);
	expect(taken).toBeLessThan(580);
});

test('a run in a smaller sample is in every larger one', () => {
	for (let run = 0; run < 200; run++) {
		if (score_sampled(id(run), definition, 10))
			expect(score_sampled(id(run), definition, 60)).toBe(true);
	}
});

test('two definitions sample different runs', () => {
	const runs = Array.from({ length: 200 }, (_, run) => id(run));

	const taken = (by: string) =>
		runs.filter((run) => score_sampled(run, by, 50)).join();

	expect(taken(definition)).not.toBe(taken(id(888_888)));
});

test('the questions ask the tenant’s question and offer every reason', () => {
	const questions = score_questions('  Did it count?  ');

	expect(questions.verdict.type).toBe('bool');
	expect(questions.verdict.instructions).toMatch(/Did it count\?$/);
	expect(Object.keys(questions.reason.criteria)).toEqual(
		Object.keys(score_reasons),
	);
});

test('yes at or above a half is a pass, with the reason picked', () => {
	expect(
		score_verdict({
			probability: 0.91,
			choice: 'result_matches_task',
		}),
	).toEqual({
		status: 'pass',
		reason: `${score_reasons.result_matches_task} (91% yes)`,
	});
	expect(
		score_verdict({ probability: 0.5, choice: undefined })?.status,
	).toBe('pass');
});

test('below a half is a fail', () => {
	expect(
		score_verdict({
			probability: 0.12,
			choice: 'problem_worked_around',
		}),
	).toEqual({
		status: 'fail',
		reason: `${score_reasons.problem_worked_around} (12% yes)`,
	});
});

test('an unknown or missing reason still gives a verdict', () => {
	for (const choice of ['constructor', '', undefined])
		expect(score_verdict({ probability: 0, choice })).toEqual({
			status: 'fail',
			reason: 'The judge gave no reason. (0% yes)',
		});
});

test('a missing or impossible probability is no verdict, never a fail', () => {
	for (const probability of [undefined, 1.4, -0.1, Number.NaN])
		expect(
			score_verdict({ probability, choice: 'no_problems' }),
		).toBeNull();
});
