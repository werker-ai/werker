import { builtin_scores, score_reasons } from '@werkerai/domain';
import { expect, test } from 'vitest';
import {
	score_by_code,
	score_questions,
	score_sampled,
	score_text_limits,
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

test('the questions ask the workspace’s question and offer every reason', () => {
	const questions = score_questions('  Did it count?  ');

	expect(questions.verdict.type).toBe('bool');
	expect(questions.verdict.instructions).toMatch(/Did it count\?$/);

	for (const [reason, answer] of [
		[questions.reason_if_yes, 'yes'],
		[questions.reason_if_no, 'no'],
	] as const) {
		expect(reason.instructions).toContain(
			`is ${answer}: Did it count?`,
		);
		expect(Object.keys(reason.criteria)).toEqual(
			Object.keys(score_reasons),
		);
	}
});

test('a room turn’s question says what a room turn is; a plain run’s does not', () => {
	const room = score_questions('Did it count?', true).verdict
		.instructions;

	const plain = score_questions('Did it count?').verdict.instructions;

	expect(room).toContain('one turn of a member in a team room');
	expect(room).toMatch(/Did it count\?$/);
	expect(plain).not.toContain('team room');
});

test('every built-in question fits the length a definition may have', () => {
	for (const { question } of builtin_scores)
		expect(question.length).toBeLessThanOrEqual(
			score_text_limits.question,
		);
});

test('yes at or above a half is a pass, with the reason for a yes', () => {
	expect(
		score_verdict({
			probability: 0.91,
			if_yes: 'result_matches_task',
			if_no: 'result_misses_task',
		}),
	).toEqual({
		status: 'pass',
		reason: `${score_reasons.result_matches_task} (91% yes)`,
	});
	expect(
		score_verdict({
			probability: 0.5,
			if_yes: undefined,
			if_no: 'result_misses_task',
		}),
	).toEqual({
		status: 'pass',
		reason: 'The judge gave no reason. (50% yes)',
	});
});

test('below a half is a fail, with the reason for a no', () => {
	expect(
		score_verdict({
			probability: 0.12,
			if_yes: 'no_problems',
			if_no: 'problem_worked_around',
		}),
	).toEqual({
		status: 'fail',
		reason: `${score_reasons.problem_worked_around} (12% yes)`,
	});
});

test('an unknown or missing reason still gives a verdict', () => {
	for (const choice of ['constructor', '', undefined])
		expect(
			score_verdict({
				probability: 0,
				if_yes: choice,
				if_no: choice,
			}),
		).toEqual({
			status: 'fail',
			reason: 'The judge gave no reason. (0% yes)',
		});
});

test('a missing or impossible probability is no verdict, never a fail', () => {
	for (const probability of [undefined, 1.4, -0.1, Number.NaN])
		expect(
			score_verdict({
				probability,
				if_yes: 'no_problems',
				if_no: 'no_problems',
			}),
		).toBeNull();
});

test('code fails a failed run on "Did what was asked", and leaves the rest to the judge', () => {
	expect(
		score_by_code({
			builtin: 'did_what_was_asked',
			status: 'failed',
		}),
	).toEqual({ status: 'fail', reason: score_reasons.run_failed });
	expect(
		score_by_code({ builtin: 'did_what_was_asked', status: 'done' }),
	).toBeNull();
	expect(
		score_by_code({ builtin: 'reported_problems', status: 'failed' }),
	).toBeNull();
	expect(
		score_by_code({ builtin: null, status: 'failed' }),
	).toBeNull();
});

test('the question names only the evidence the judge is sent', () => {
	expect(
		score_questions('Did it count?', false, false).verdict
			.instructions,
	).not.toContain('step');
	expect(
		score_questions('Did it count?').verdict.instructions,
	).toContain("each step's report");
});
