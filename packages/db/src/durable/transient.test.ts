import pg from 'pg';
import { expect, test } from 'vitest';
import {
	DurableClaimLost,
	DurableOutcomeUnknown,
	is_transient_db_error,
} from './state.ts';

const coded = (code: string) =>
	Object.assign(new pg.DatabaseError('failed', 0, 'error'), { code });

test('connection, shutdown and serialization failures pass; others do not', () => {
	for (const code of ['08006', '57P01', '53300', '40001', '40P01'])
		expect(is_transient_db_error(coded(code))).toBe(true);

	for (const message of [
		'Connection terminated unexpectedly',
		'read ECONNRESET',
		'connect ECONNREFUSED 127.0.0.1:5432',
	])
		expect(is_transient_db_error(new Error(message))).toBe(true);

	for (const error of [
		coded('23505'),
		coded('42P01'),
		new DurableClaimLost('held'),
		new DurableOutcomeUnknown('maybe', { cause: coded('08006') }),
	])
		expect(is_transient_db_error(error)).toBe(false);
});
