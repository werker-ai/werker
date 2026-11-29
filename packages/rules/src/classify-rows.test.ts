import { expect, test } from 'vitest';
import {
	ranked_rows,
	row_key,
	row_request,
	row_state,
} from './classify-rows.ts';

const question = {
	instructions: 'Is `row.text` a complaint about delivery?',
	true: 'It complains that an order arrived late, damaged or not at all.',
	false: 'It is about something else, or praises the delivery.',
};

test('the classifier sees only the named fields of a row', () => {
	const row = { id: 7, text: 'Late again', email: 'a@b.c' };

	expect(row_state(row, ['text'])).toEqual({
		row: { text: 'Late again' },
	});
	expect(row_state(row, undefined)).toEqual({ row });
	expect(row_state(row, ['missing'])).toEqual({ row: {} });
});

test('each row is asked one yes/no question', () => {
	const request = row_request({ row: { text: 'x' } }, question);

	expect(request.questions.matches).toMatchObject({
		type: 'bool',
		instructions: question.instructions,
		criteria: { true: question.true, false: question.false },
	});
});

test('the same question about the same row is one key, another row another', () => {
	expect(row_key({ row: { a: 1 } }, question)).toBe(
		row_key({ row: { a: 1 } }, question),
	);
	expect(row_key({ row: { a: 1 } }, question)).not.toBe(
		row_key({ row: { a: 2 } }, question),
	);
});

test('rows come back by probability, limited, ties in their own order', () => {
	const scored = [
		{ index: 0, probability: 0.2 },
		{ index: 1, probability: 0.9 },
		{ index: 2, probability: 0.9 },
		{ index: 3, probability: 0.5 },
	];

	expect(
		ranked_rows(scored, 'desc', 3).map((row) => row.index),
	).toEqual([1, 2, 3]);
	expect(ranked_rows(scored, 'asc', 1)).toEqual([
		{ index: 0, probability: 0.2 },
	]);
	expect(ranked_rows(scored, 'desc', -1)).toEqual([]);
});
