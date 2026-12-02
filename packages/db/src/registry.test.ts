import { record_tables, things } from '@werkerai/domain';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';

const sql_directory = join(import.meta.dirname, '..', 'sql');

const not_columns = /^(primary|foreign|unique|check|constraint)\b/i;

const unquoted = (name: string) => name.replaceAll('"', '');

/** The text between the bracket at `open` and the one that closes it. */
function bracketed(sql: string, open: number) {
	let depth = 0;
	let quoted = false;

	for (let at = open; at < sql.length; at++) {
		// Brackets inside a string literal, such as a JSON default, do not count.
		if (sql[at] === "'") quoted = !quoted;

		if (quoted) continue;

		if (sql[at] === '(') depth++;

		if (sql[at] === ')') depth--;

		if (depth === 0) return sql.slice(open + 1, at);
	}

	throw new Error('Unclosed bracket in the schema.');
}

/** A table body's definitions, split at commas outside brackets. */
function definitions(body: string) {
	const parts: string[] = [];
	let depth = 0;
	let quoted = false;
	let current = '';

	for (const character of body) {
		if (character === "'") quoted = !quoted;

		if (quoted) {
			current += character;
			continue;
		}

		if (character === '(') depth++;

		if (character === ')') depth--;

		if (character === ',' && depth === 0) {
			parts.push(current);
			current = '';
		} else {
			current += character;
		}
	}

	return [...parts, current].map((part) => part.trim());
}

/** Every table in packages/db/sql with its columns, in order. */
function schema_tables() {
	const tables = new Map<string, string[]>();

	for (const file of readdirSync(sql_directory).sort()) {
		const sql = readFileSync(join(sql_directory, file), 'utf8')
			// Comments can hold brackets and commas.
			.replace(/--[^\n]*/g, '');

		for (const match of sql.matchAll(
			/create table\s+([\w."]+)\s*\(/gi,
		)) {
			const body = bracketed(sql, match.index + match[0].length - 1);

			tables.set(
				unquoted(match[1] ?? ''),
				definitions(body)
					.filter((part) => part && !not_columns.test(part))
					.map((part) => unquoted(part.split(/\s+/)[0] ?? '')),
			);
		}

		for (const match of sql.matchAll(
			/alter table\s+([\w."]+)([^;]*);/gi,
		)) {
			const name = unquoted(match[1] ?? '');
			const columns = tables.get(name);

			const moved = /^\s*set schema\s+([\w"]+)\s*$/i.exec(
				match[2] ?? '',
			);

			// A table moved to another schema is named by it from then on.
			if (moved && columns) {
				tables.delete(name);
				tables.set(
					`${unquoted(moved[1] ?? '')}.${name.split('.').at(-1)}`,
					columns,
				);
			}

			for (const added of (match[2] ?? '').matchAll(
				/add column\s+(?:if not exists\s+)?([\w"]+)/gi,
			))
				columns?.push(unquoted(added[1] ?? ''));
		}

		// A table dropped later in the squashed schema is gone.
		for (const match of sql.matchAll(
			/drop table\s+(?:if exists\s+)?([\w."]+)/gi,
		))
			tables.delete(unquoted(match[1] ?? ''));
	}

	return tables;
}

/** Every table the registry lists, with the columns it claims. */
function registry_tables() {
	return [
		...Object.entries(things).flatMap(([thing, entry]) =>
			Object.entries(entry.tables).map(([table, columns]) => ({
				table,
				columns,
				owner: `things.${thing}`,
			})),
		),
		...Object.entries(record_tables).map(([table, entry]) => ({
			table,
			columns: entry.columns,
			owner: 'record_tables',
		})),
	];
}

const registry = 'packages/domain/src/registry.ts';

test('every table in the schema is listed in the registry', () => {
	const listed = new Set(
		registry_tables().map((entry) => entry.table),
	);

	const missing = [...schema_tables().keys()].filter(
		(table) => !listed.has(table),
	);

	expect(
		missing,
		`Add these tables to things or record_tables in ${registry}`,
	).toEqual([]);
});

test('the registry lists no table twice and none the schema lacks', () => {
	const tables = registry_tables().map((entry) => entry.table);
	const schema = schema_tables();

	expect(tables.filter((table) => !schema.has(table))).toEqual([]);
	expect(new Set(tables).size).toBe(tables.length);
});

test('every column in the schema is listed in the registry', () => {
	const schema = schema_tables();

	const differences = registry_tables().flatMap((entry) => {
		if (entry.columns === 'external') return [];
		const columns = schema.get(entry.table) ?? [];
		const claimed: readonly string[] = entry.columns;

		return [
			...columns
				.filter((column) => !claimed.includes(column))
				.map(
					(column) =>
						`${entry.table}.${column} is not listed in ${entry.owner}`,
				),
			...claimed.flatMap((column) =>
				columns.includes(column)
					? []
					: [
							`${entry.owner} lists ${entry.table}.${column}, which the schema lacks`,
						],
			),
		];
	});

	expect(differences, `Update ${registry}`).toEqual([]);
});
