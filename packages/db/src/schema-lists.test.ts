import {
	active_run_statuses,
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

	expect(lists.length).toBeGreaterThan(5);

	for (const list of lists) expect(groups).toContain(sorted(list));
});

test("the schema's sandbox provider checks list domain's providers", () => {
	const lists = [
		...schema.matchAll(/(?:sandbox_)?adapter IN \(([^)]*)\)/g),
	].map((match) =>
		[...(match[1] ?? '').matchAll(/'([a-z-]+)'/g)].map(
			(word) => word[1] ?? '',
		),
	);

	expect(lists).toHaveLength(2);

	for (const list of lists)
		expect(sorted(list)).toBe(sorted(sandbox_adapter_names));
});

test("the schema's run outcome check lists domain's labels", () => {
	const list = /outcome IN \(([^)]*)\)/.exec(schema)?.[1] ?? '';

	expect(
		sorted(
			[...list.matchAll(/'([a-z]+)'/g)].map((word) => word[1] ?? ''),
		),
	).toBe(sorted(run_outcome_labels));
});
