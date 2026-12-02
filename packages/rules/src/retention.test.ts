import { expect, test } from 'vitest';
import {
	parse_retention_days,
	retention_days_limit,
	valid_retention_days,
} from './retention.ts';

test('an empty field keeps for ever', () => {
	expect(parse_retention_days('  ')).toEqual({
		ok: true,
		days: null,
	});
});

test('a whole number of days in range is read', () => {
	expect(parse_retention_days(' 90 ')).toEqual({
		ok: true,
		days: 90,
	});
	expect(parse_retention_days(String(retention_days_limit))).toEqual({
		ok: true,
		days: retention_days_limit,
	});
});

test('anything else is a problem', () => {
	for (const text of ['0', '-5', '1.5', 'abc', '1e2', '99999'])
		expect(parse_retention_days(text).ok).toBe(false);
});

test('valid_retention_days takes null or an in-range integer', () => {
	expect(valid_retention_days(null)).toBe(true);
	expect(valid_retention_days(30)).toBe(true);
	expect(valid_retention_days(0)).toBe(false);
	expect(valid_retention_days(2.5)).toBe(false);
	expect(valid_retention_days(retention_days_limit + 1)).toBe(false);
});
