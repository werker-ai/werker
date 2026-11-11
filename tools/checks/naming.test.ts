import assert from 'node:assert/strict';
import { test } from 'node:test';
import { naming_issues } from './naming.ts';

const check = (text: string, file = 'packages/core/src/example.ts') =>
	naming_issues(file, text);

await test('allows snake_case names, PascalCase types and library names unchanged', () => {
	assert.deepEqual(
		check(`
		import { execFileSync } from 'node:child_process';
		import path from 'node:path';
		import * as filesystem from 'node:fs';
		export { execFileSync } from 'node:child_process';
		import { queue_run, type RunSummary } from '@werkerai/core';
		interface AuthConfig { base_url: string }
		type RunState = AuthConfig;
		class RunError extends Error {}
		const { baseURL: base_url, ...rest_fields } = config;
		const [first_run] = runs;
		const fetch_run = (run_id: string) => run_id;
		function save_run(expected_version: number) { return { expectedVersion: expected_version }; }
		const options = { baseURL: base_url, getSession: () => null };
		export { fetch_run, RunState };
	`),
		[],
	);
});

for (const source of [
	'const testConfig = {};',
	'let currentRun; var oldRun;',
	'const LEASE_SECONDS = 30;',
	'function runFixture() {}',
	'const run = function namedFunction() {};',
	'const run = (runId: string) => runId;',
	'const { baseURL } = config;',
	'const [firstRun] = runs;',
	'import appHelpers from "./helpers.ts";',
	'import { runFixture } from "./fixture.ts";',
	'export { run_fixture as runFixture };',
	'import { execFileSync as exec_file_sync } from "node:child_process";',
	'interface auth_config {}',
	'type run_state = string;',
	'interface RunDetails { displayName: string }',
	'class RunStore { recordedAt = ""; }',
]) {
	await test(`rejects inconsistent naming: ${source}`, () => {
		assert.ok(check(source).length > 0);
	});
}

await test('allows SvelteKit HTTP handler names only in endpoint files', () => {
	const code =
		'export const GET = () => new Response(); export async function POST() {}';

	assert.deepEqual(
		check(code, 'apps/web/src/routes/api/example/+server.ts'),
		[],
	);
	assert.equal(check(code).length, 2);
});

await test('checks Svelte script names with their line, not markup', () => {
	const issues = check(
		'<h1>testConfig</h1>\n<script lang="ts">\nconst testConfig = {};\n</script>',
		'apps/web/src/routes/example.svelte',
	);

	assert.equal(issues.length, 1);
	assert.equal(issues[0]?.line, 3);
});

await test('allows allowlisted external contract keys', () => {
	assert.deepEqual(
		check(
			'interface Manifest { devDependencies?: Record<string, string> }',
		),
		[],
	);
});
