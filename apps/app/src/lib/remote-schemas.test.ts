import * as v from 'valibot';
import { describe, expect, it } from 'vitest';
import {
	resumes_schema,
	time_zone_schema,
} from './remote-schemas.js';

describe('time_zone_schema', () => {
	it('accepts a zone name of up to 64 characters', () => {
		expect(v.parse(time_zone_schema, 'Europe/London')).toBe(
			'Europe/London',
		);
		expect(v.is(time_zone_schema, 'a'.repeat(64))).toBe(true);
	});

	it('rejects a longer name', () => {
		expect(v.is(time_zone_schema, 'a'.repeat(65))).toBe(false);
	});
});

describe('resumes_schema', () => {
	it.each([
		['0', 0],
		['7', 7],
		['2147483647', 2147483647],
	])('reads %s as a number', (text, count) => {
		expect(v.parse(resumes_schema, text)).toBe(count);
	});

	it.each(['', '-1', '1.5', ' 1', '1e3', '2147483648'])(
		'rejects %j',
		(text) => {
			expect(v.safeParse(resumes_schema, text).success).toBe(false);
		},
	);

	it('rejects a number: the form field is text', () => {
		expect(v.safeParse(resumes_schema, 3).success).toBe(false);
	});
});
