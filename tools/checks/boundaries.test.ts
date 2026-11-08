import assert from 'node:assert/strict';
import {
	mkdirSync,
	mkdtempSync,
	rmSync,
	writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { inspect_boundaries } from './boundaries.ts';

function fixture(
	context: TestContext,
	files: Record<string, string> = {},
	overrides: Record<string, Record<string, unknown>> = {},
) {
	const root = mkdtempSync(join(tmpdir(), 'werker-boundaries-'));
	context.after(() => rmSync(root, { recursive: true, force: true }));
	const manifests: Record<string, Record<string, unknown>> = {
		'': { name: 'werker' },
		'packages/domain': { name: '@werkerai/domain' },
		'packages/rules': {
			name: '@werkerai/rules',
			dependencies: { '@werkerai/domain': 'workspace:*' },
		},
		'packages/core': {
			name: '@werkerai/core',
			dependencies: {
				'@werkerai/domain': 'workspace:*',
				'@werkerai/rules': 'workspace:*',
			},
		},
		'apps/web': {
			name: '@werkerai/web',
			dependencies: { '@werkerai/core': 'workspace:*' },
		},
	};
	for (const [path, manifest] of Object.entries(manifests)) {
		const directory = join(root, path);
		mkdirSync(join(directory, 'src'), { recursive: true });
		writeFileSync(
			join(directory, 'package.json'),
			JSON.stringify({
				exports: { '.': './src/index.ts' },
				...manifest,
				...overrides[path],
			}),
		);
		writeFileSync(join(directory, 'src/index.ts'), 'export {};');
	}
	for (const [path, source] of Object.entries(files)) {
		const file = join(root, path);
		mkdirSync(dirname(file), { recursive: true });
		writeFileSync(file, source);
	}
	return root;
}

await test('accepts the domain to rules to core dependency direction', (context) => {
	const root = fixture(context, {
		'packages/rules/src/index.ts':
			"import type {} from '@werkerai/domain';",
		'packages/core/src/index.ts': "export {} from '@werkerai/rules';",
		'apps/web/src/index.ts': "import {} from '@werkerai/core';",
	});
	assert.deepEqual(inspect_boundaries(root).issues, []);
});

await test('rejects forbidden dependencies even before they are imported', (context) => {
	const root = fixture(
		context,
		{},
		{
			'packages/domain': {
				dependencies: { '@werkerai/core': 'workspace:*' },
			},
		},
	);
	assert.match(
		inspect_boundaries(root).issues[0].message,
		/must not depend on @werkerai\/core/,
	);
});

await test('rules cannot import application orchestration', (context) => {
	const root = fixture(context, {
		'packages/rules/src/index.ts': "import {} from '@werkerai/core';",
	});
	assert.ok(
		inspect_boundaries(root).issues.some(
			(issue) =>
				issue.message ===
				'@werkerai/rules must not import @werkerai/core.',
		),
	);
});

await test('workspace imports must be declared by the importing package', (context) => {
	const root = fixture(context, {
		'apps/web/src/index.ts': "import {} from '@werkerai/rules';",
	});
	assert.match(
		inspect_boundaries(root).issues[0].message,
		/Declare @werkerai\/rules/,
	);
});

await test('rejects private package imports and permits exported subpaths', (context) => {
	const root = fixture(
		context,
		{
			'packages/rules/src/index.ts':
				"import {} from '@werkerai/domain/src/index.ts';",
			'packages/core/src/index.ts':
				"import {} from '@werkerai/domain/requests';",
		},
		{
			'packages/domain': {
				exports: {
					'.': './src/index.ts',
					'./requests': './src/requests.ts',
				},
			},
		},
	);
	const issues = inspect_boundaries(root).issues;
	assert.equal(issues.length, 1);
	assert.match(issues[0].message, /is not a public package export/);
});

await test('rejects relative source imports across workspaces', (context) => {
	const root = fixture(context, {
		'packages/rules/src/index.ts':
			"import {} from '../../core/src/index.ts';",
	});
	assert.match(
		inspect_boundaries(root).issues[0].message,
		/Cross-workspace source import/,
	);
});

await test('packages cannot import application workspaces', (context) => {
	const root = fixture(context, {
		'packages/core/src/index.ts': "import {} from '@werkerai/web';",
	});
	assert.ok(
		inspect_boundaries(root).issues.some(
			(issue) =>
				issue.message ===
				'Application workspaces are not package APIs.',
		),
	);
});

await test('rejects unknown workspace names', (context) => {
	const root = fixture(context, {
		'packages/core/src/index.ts':
			"import {} from '@werkerai/missing';",
	});
	assert.equal(
		inspect_boundaries(root).issues[0].message,
		'Unknown workspace @werkerai/missing.',
	);
});

await test('keeps Node runtime imports out of domain and rules', (context) => {
	const root = fixture(context, {
		'packages/domain/src/index.ts': "import fs from 'node:fs';",
	});
	assert.match(
		inspect_boundaries(root).issues[0].message,
		/runtime-agnostic/,
	);
});

await test('checks Svelte imports, not text that resembles imports', (context) => {
	const root = fixture(context, {
		'apps/web/src/Page.svelte': [
			'<script lang="ts">',
			"import {} from '@werkerai/core/src/index.ts';",
			'</script>',
			'<p>import anything</p>',
		].join('\n'),
	});
	assert.equal(inspect_boundaries(root).issues.length, 1);
	assert.equal(inspect_boundaries(root).issues[0].line, 2);
});

await test('does not scan dependencies or generated output', (context) => {
	const root = fixture(context, {
		'packages/core/node_modules/dependency/index.ts':
			"import '@werkerai/missing';",
		'apps/web/.svelte-kit/generated.ts':
			"import '@werkerai/missing';",
	});
	assert.deepEqual(inspect_boundaries(root).issues, []);
});

await test('allows Node test utilities in otherwise runtime-agnostic packages', (context) => {
	const root = fixture(context, {
		'packages/domain/src/request.test.ts':
			"import { test } from 'node:test';",
		'packages/rules/src/request.test.ts':
			"import assert from 'node:assert/strict';",
	});
	assert.deepEqual(inspect_boundaries(root).issues, []);
});

await test('allows core to use Node runtime capabilities', (context) => {
	const root = fixture(context, {
		'packages/core/src/index.ts': "import fs from 'node:fs';",
	});
	assert.deepEqual(inspect_boundaries(root).issues, []);
});

await test('reports Svelte parse failures instead of silently skipping a file', (context) => {
	const root = fixture(context, {
		'apps/web/src/Broken.svelte': '<script>import {',
	});
	assert.match(
		inspect_boundaries(root).issues[0].message,
		/Could not parse imports/,
	);
});
