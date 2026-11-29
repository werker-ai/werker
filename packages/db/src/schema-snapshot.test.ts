import { expect, test } from 'vitest';
import { normalise_dump } from './schema-snapshot.ts';

test('a dump is the same whatever the run or the Postgres patch version', () => {
	const dump = (guard: string, version: string) =>
		[
			'--',
			'-- PostgreSQL database dump',
			'--',
			'',
			`\\restrict ${guard}`,
			'',
			`-- Dumped from database version ${version}`,
			`-- Dumped by pg_dump version ${version}`,
			'',
			'',
			'',
			'CREATE TABLE t (id uuid);',
			'',
			`\\unrestrict ${guard}`,
			'',
		].join('\n');

	const first = normalise_dump(dump('abc123', '17.6'));

	expect(normalise_dump(dump('zz9', '17.7'))).toBe(first);
	expect(first).toContain('CREATE TABLE t (id uuid);');
	expect(first).not.toContain('restrict');
	expect(first).not.toContain('Dumped from');
	expect(first).not.toMatch(/\n{3}/);
	expect(first.startsWith('-- Werker')).toBe(true);
});
