import assert from 'node:assert/strict';
import { test } from 'node:test';
import { collect_imports } from './source.ts';

await test('collects imports, re-exports, import types, dynamic imports, and require', () => {
	const imports = collect_imports(
		'example.ts',
		[
			"import type { Request } from '@werkerai/domain';",
			"export { check } from '@werkerai/rules';",
			"const core = import('@werkerai/core');",
			"type Core = import('@werkerai/core');",
			"const rules = require('@werkerai/rules');",
			"// import '@werkerai/not-an-import';",
			'const text = "import anything from a string";',
		].join('\n'),
	);

	assert.deepEqual(imports, [
		{ specifier: '@werkerai/domain', line: 1 },
		{ specifier: '@werkerai/rules', line: 2 },
		{ specifier: '@werkerai/core', line: 3 },
		{ specifier: '@werkerai/core', line: 4 },
		{ specifier: '@werkerai/rules', line: 5 },
	]);
});

await test('uses the Svelte parser for both script blocks and preserves line numbers', () => {
	const imports = collect_imports(
		'example.svelte',
		[
			'<!-- <script>import fake from "not-an-import";</script> -->',
			'<script module lang="ts">',
			"import type { WorkflowRequest } from '@werkerai/domain';",
			'</script>',
			'<script lang="ts">',
			"import { prepare_workflow_request } from '@werkerai/core';",
			'</script>',
			'<p>Werker</p>',
		].join('\n'),
	);

	assert.deepEqual(imports, [
		{ specifier: '@werkerai/domain', line: 3 },
		{ specifier: '@werkerai/core', line: 6 },
	]);
});

await test('accepts scriptless Svelte components', () => {
	assert.deepEqual(
		collect_imports('example.svelte', '<p>Werker</p>'),
		[],
	);
});
