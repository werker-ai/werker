import * as db_api from '@werkerai/db';
import { retention_days_limit } from '@werkerai/rules';
import { expect, test, vi } from 'vitest';
import { update_retention_settings } from './retention.ts';

vi.mock('@werkerai/db', async (original) => ({
	...(await original<typeof import('@werkerai/db')>()),
	update_retention_settings: vi.fn(async () => {}),
}));

// SAFETY: @werkerai/db is mocked, so db is only handed on, never used.
const db = {} as db_api.Db;

test('a whole number of days or null is saved', async () => {
	await update_retention_settings(db, {
		keep_audit_days: 30,
		keep_run_detail_days: null,
	});

	expect(db_api.update_retention_settings).toHaveBeenCalledWith(db, {
		keep_audit_days: 30,
		keep_run_detail_days: null,
	});
});

test('anything else is refused', () => {
	for (const days of [0, -1, 1.5, retention_days_limit + 1])
		expect(() =>
			update_retention_settings(db, { keep_audit_days: days }),
		).toThrow(TypeError);
});
