import { retention_defaults } from '@werkerai/domain';
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

const migration = readFileSync(
	new URL(
		'../sql/002_durable_state_and_project_removals.sql',
		import.meta.url,
	),
	'utf8',
);

test("the retention defaults are the schema's column defaults", () => {
	const defaults = Object.fromEntries(
		[
			...migration.matchAll(
				/(keep_[a-z_]+_days) integer DEFAULT (\d+) CHECK/g,
			),
		].map((match) => [match[1], Number(match[2])]),
	);

	expect(defaults).toEqual(retention_defaults);
});
