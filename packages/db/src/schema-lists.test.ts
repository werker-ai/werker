import {
	active_run_statuses,
	attachment_count_limit,
	attachment_file_mb_limit,
	finished_run_statuses,
	run_outcome_labels,
	run_statuses,
	sandbox_adapter_names,
	working_run_statuses,
} from '@werkerai/domain';
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

const schema = readFileSync(
	new URL('../sql/001_schema.sql', import.meta.url),
	'utf8',
);

const sorted = (list: readonly string[]) =>
	[...list].sort().join(',');

// A step's result is done, failed or waiting for the person; it shares
// the words with runs but is its own list (domain `StepStatus`).
const step_statuses = ['done', 'failed', 'needs_input'];

const groups = new Set(
	[
		run_statuses,
		active_run_statuses,
		working_run_statuses,
		finished_run_statuses,
		step_statuses,
	].map(sorted),
);

test("the schema's run status lists are domain's groups", () => {
	const known = new Set<string>(run_statuses);

	const lists = [
		...schema.matchAll(/status IN \(([^)]*)\)/g),
	].flatMap((match) => {
		const list = [...(match[1] ?? '').matchAll(/'([a-z_]+)'/g)].map(
			(word) => word[1] ?? '',
		);

		return list.length && list.every((status) => known.has(status))
			? [list]
			: [];
	});

	// The full list is the `run_status` type (below); these are the
	// subsets functions and indexes test for.
	expect(lists.length).toBeGreaterThan(3);

	for (const list of lists) expect(groups).toContain(sorted(list));
});

/** The values a `CREATE DOMAIN <name>` allows, in the schema. */
function domain_values(name: string) {
	const check = new RegExp(
		`CREATE DOMAIN ${name} AS text\\s+CHECK \\(VALUE IN \\(([^)]*)\\)`,
	).exec(schema)?.[1];

	return [...(check ?? '').matchAll(/'([a-z_-]+)'/g)].map(
		(word) => word[1] ?? '',
	);
}

test("the schema's run status type lists domain's run statuses", () => {
	expect(sorted(domain_values('run_status'))).toBe(
		sorted(run_statuses),
	);
});

test("the schema's sandbox adapter type lists domain's providers", () => {
	const snapshot = readFileSync(
		new URL('../schema.sql', import.meta.url),
		'utf8',
	);

	const check =
		/CONSTRAINT sandbox_adapter_check CHECK ([^;]+);/.exec(
			snapshot,
		)?.[1];

	const providers = [
		...(check ?? '').matchAll(/'([^']+)'::text/g),
	].map((match) => match[1] ?? '');

	expect(sorted(providers)).toBe(sorted(sandbox_adapter_names));
	// Every column of providers uses the one type.
	expect(schema).not.toMatch(/adapter IN \(/);
});

test("the schema's run outcome check lists domain's labels", () => {
	const list = /outcome IN \(([^)]*)\)/.exec(schema)?.[1] ?? '';

	expect(
		sorted(
			[...list.matchAll(/'([a-z]+)'/g)].map((word) => word[1] ?? ''),
		),
	).toBe(sorted(run_outcome_labels));
});

test("the attachment settings' defaults and ranges are domain's", () => {
	const sql = readFileSync(
		new URL('../sql/006_run_attachments.sql', import.meta.url),
		'utf8',
	);

	for (const [column, limit] of [
		['attachment_count', attachment_count_limit],
		['attachment_file_mb', attachment_file_mb_limit],
	] as const) {
		expect(sql).toContain(
			`${column} integer NOT NULL DEFAULT ${limit.default}`,
		);
		expect(sql).toContain(
			`CHECK (${column} BETWEEN 1 AND ${limit.max})`,
		);
	}
});
