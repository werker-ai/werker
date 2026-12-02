import * as v from 'valibot';
import { describe, expect, it } from 'vitest';
import { resumes_field } from './remote-schemas.js';

describe('resumes_field', () => {
	it.each([
		['0', 0],
		['7', 7],
		['2147483647', 2147483647],
	])('reads %s as a number', (text, count) => {
		expect(v.parse(resumes_field, text)).toBe(count);
	});

	it.each(['', '-1', '1.5', ' 1', '1e3', '2147483648'])(
		'rejects %j',
		(text) => {
			expect(v.safeParse(resumes_field, text).success).toBe(false);
		},
	);

	it('rejects a number: the form field is text', () => {
		expect(v.safeParse(resumes_field, 3).success).toBe(false);
	});
});
