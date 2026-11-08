import assert from 'node:assert/strict';
import { test } from 'node:test';
import { collect_imports } from './source.ts';

await test('collects imports, re-exports, import types, dynamic imports, and require', () => {
	const imports = collect_imports(
		'example.ts',
		[
			"import type { Request } from '@werker/domain';",
			"export { check } from '@werker/rules';",
			"const core = import('@werker/core');",
			"type Core = import('@werker/core');",
			"const rules = require('@werker/rules');",
			"// import '@werker/not-an-import';",
			'const text = "import anything from a string";',
		].join('\n'),
	);

	assert.deepEqual(imports, [
		{ specifier: '@werker/domain', line: 1 },
		{ specifier: '@werker/rules', line: 2 },
		{ specifier: '@werker/core', line: 3 },
		{ specifier: '@werker/core', line: 4 },
		{ specifier: '@werker/rules', line: 5 },
	]);
});

await test('uses the Svelte parser for both script blocks and preserves line numbers', () => {
	const imports = collect_imports(
		'example.svelte',
		[
			'<!-- <script>import fake from "not-an-import";</script> -->',
			'<script module lang="ts">',
			"import type { WorkflowRequest } from '@werker/domain';",
			'</script>',
			'<script lang="ts">',
			"import { prepare_workflow_request } from '@werker/core';",
			'</script>',
			'<p>Werker</p>',
		].join('\n'),
	);

	assert.deepEqual(imports, [
		{ specifier: '@werker/domain', line: 3 },
		{ specifier: '@werker/core', line: 6 },
	]);
});

await test('accepts scriptless Svelte components', () => {
	assert.deepEqual(
		collect_imports('example.svelte', '<p>Werker</p>'),
		[],
	);
});
