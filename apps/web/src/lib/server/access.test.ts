import { describe, expect, it } from 'vitest';
import { safe_next } from './access.js';

describe('safe_next', () => {
	it.each([
		'/',
		'/new',
		'/runs/123?after=4#events',
		'/workflows?name=hello%20world',
		'/agents/caf%C3%A9',
	])('preserves the local path %s', (next) => {
		expect(safe_next(next)).toBe(next);
	});

	it.each([
		null,
		'',
		'new',
		'https://example.invalid',
		'//example.invalid',
		'///example.invalid',
	])('falls back for a non-local path %s', (next) => {
		expect(safe_next(next)).toBe('/new');
	});

	it.each([
		'/\\example.invalid',
		'/runs\\123',
		'/new?next=\\example.invalid',
		'/new#\\example.invalid',
	])('rejects backslashes anywhere in %s', (next) => {
		expect(safe_next(next)).toBe('/new');
	});

	it('rejects every C0, DEL and C1 control character', () => {
		for (let code = 0; code <= 0x9f; code++) {
			if (code > 0x1f && code < 0x7f) continue;
			const control = String.fromCharCode(code);

			for (const next of [
				`/${control}/example.invalid`,
				`/runs/${control}123`,
				`/new?next=${control}`,
				`/new#${control}`,
			]) {
				expect(safe_next(next)).toBe('/new');
			}
		}
	});
});
