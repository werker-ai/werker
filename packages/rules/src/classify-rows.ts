import type { JsonValue } from '@werkerai/domain';

/**
 * Limits on `tools.classify_rows`: classifier calls at once, rows in
 * one call, and input tokens across one run's row scoring. A call that
 * reaches a limit stops and says which.
 */
export const classify_rows_limits = {
	at_once: 8,
	rows: 1000,
	run_input_tokens: 2_000_000,
} as const;

/** One yes/no question asked of every row. */
export type RowQuestion = {
	readonly instructions: string;
	readonly true: string;
	readonly false: string;
};

/** A row as a script passed it, parsed to plain JSON. */
type Row = Readonly<Record<string, JsonValue>>;

/** What the classifier is shown of a row: the named fields, or all of it. */
export function row_state(
	row: Row,
	fields: readonly string[] | undefined,
) {
	if (!fields?.length) return { row };

	return {
		row: Object.fromEntries(
			fields
				.filter((field) => field in row)
				.map((field) => [field, row[field]]),
		),
	};
}

/** classify@1's request for one row: its state and the one question. */
export function row_request(
	state: { row: Row },
	question: RowQuestion,
) {
	return {
		state,
		questions: {
			matches: {
				type: 'bool',
				instructions: question.instructions,
				criteria: { true: question.true, false: question.false },
			},
		},
	} as const;
}

/** The same question about the same row state, as one key. */
export const row_key = (state: { row: Row }, question: RowQuestion) =>
	JSON.stringify([
		question.instructions,
		question.true,
		question.false,
		state,
	]);

/**
 * The scored rows by probability (highest first unless `order` is
 * `asc`), the first `limit`, each with its index in the rows given.
 * Ties keep the rows' own order.
 */
export function ranked_rows(
	scored: readonly { index: number; probability: number }[],
	order: 'asc' | 'desc',
	limit: number,
) {
	const sign = order === 'asc' ? 1 : -1;

	return [...scored]
		.sort(
			(a, b) =>
				sign * (a.probability - b.probability) || a.index - b.index,
		)
		.slice(0, Math.max(0, Math.floor(limit)));
}
