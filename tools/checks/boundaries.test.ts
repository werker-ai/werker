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
import { inspect_boundaries, type Manifest } from './boundaries.ts';

function fixture(
	context: TestContext,
	files: Record<string, string> = {},
	overrides: Record<string, Partial<Manifest>> = {},
) {
	const root = mkdtempSync(join(tmpdir(), 'werker-boundaries-'));
	context.after(() => rmSync(root, { recursive: true, force: true }));

	const manifests = {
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
		'packages/db': {
			name: '@werkerai/db',
			dependencies: { '@werkerai/domain': 'workspace:*' },
		},
		'apps/web': {
			name: '@werkerai/web',
			dependencies: { '@werkerai/core': 'workspace:*' },
		},
	} satisfies Record<string, Manifest>;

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

await test('an app may be imported only where the policy names it', (context) => {
	const root = fixture(
		context,
		{
			'apps/reels/src/index.ts': "import {} from '@werkerai/web';",
			'apps/worker/src/index.ts': "import {} from '@werkerai/web';",
		},
		{},
	);

	for (const name of ['reels', 'worker'])
		writeFileSync(
			join(root, `apps/${name}/package.json`),
			JSON.stringify({
				name: `@werkerai/${name}`,
				dependencies: { '@werkerai/web': 'workspace:*' },
			}),
		);

	const private_imports = inspect_boundaries(root).issues.filter(
		(issue) =>
			issue.message ===
			'Application workspaces are not package APIs.',
	);

	assert.deepEqual(
		private_imports.map((issue) => issue.file),
		['apps/worker/src/index.ts'],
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

const messages = (root: string) =>
	inspect_boundaries(root).issues.map((issue) => issue.message);

await test('requires every workspace to have a boundary policy', (context) => {
	const root = fixture(
		context,
		{},
		{ 'packages/db': { name: '@werkerai/unlisted' } },
	);

	assert.ok(
		messages(root).includes(
			'@werkerai/unlisted has no boundary policy; add it to tools/checks/policy.ts.',
		),
	);
});

await test('apps cannot reach past core into the database package', (context) => {
	const root = fixture(
		context,
		{ 'apps/web/src/index.ts': "import {} from '@werkerai/db';" },
		{
			'apps/web': {
				dependencies: {
					'@werkerai/core': 'workspace:*',
					'@werkerai/db': 'workspace:*',
				},
			},
		},
	);

	assert.ok(
		messages(root).includes(
			'@werkerai/web must not depend on @werkerai/db.',
		),
	);
	assert.ok(
		messages(root).includes(
			'@werkerai/web must not import @werkerai/db.',
		),
	);
});

await test('only the database package may use pg', (context) => {
	const root = fixture(
		context,
		{
			'apps/web/src/index.ts': "import pg from 'pg';",
			'packages/db/src/index.ts': "import pg from 'pg';",
		},
		{ 'packages/core': { dependencies: { pg: '8.0.0' } } },
	);

	const found = messages(root).filter((message) =>
		message.startsWith('pg belongs to @werkerai/db'),
	);

	// The web import and the core manifest; the db import is allowed.
	assert.equal(found.length, 2);
});

await test('keeps Pi inside the runtime and connections packages', (context) => {
	const root = fixture(context, {
		'packages/core/src/index.ts': [
			"import {} from '@earendil-works/pi-durable';",
			"import {} from '@earendil-works/pi-ai/providers/openai';",
		].join('\n'),
	});

	assert.ok(
		messages(root).some((message) =>
			message.startsWith(
				'@earendil-works/pi-durable belongs to @werkerai/runtime',
			),
		),
	);
	assert.ok(
		messages(root).some((message) =>
			message.startsWith(
				'@earendil-works/pi-ai belongs to @werkerai/connections',
			),
		),
	);
});

await test('SQL files live only in the database package', (context) => {
	const root = fixture(context, {
		'packages/db/sql/001_init.sql': 'SELECT 1;',
		'apps/web/src/schema.sql': 'SELECT 1;',
	});

	const issues = inspect_boundaries(root).issues.filter((issue) =>
		issue.message.startsWith('SQL belongs under packages/db/'),
	);

	assert.deepEqual(
		issues.map((issue) => issue.file),
		['apps/web/src/schema.sql'],
	);
});

await test('skips the naming check only in vendored directories', (context) => {
	const source = 'export const camelCase = 1;';

	const root = fixture(context, {
		'packages/ui/package.json': JSON.stringify({
			name: '@werkerai/ui',
		}),
		'packages/ui/src/components/ui/button/index.ts': source,
		'apps/web/src/lib/owned.ts': source,
	});

	const issues = inspect_boundaries(root).issues.filter((issue) =>
		issue.message.includes('snake_case (camelCase)'),
	);

	assert.deepEqual(
		issues.map((issue) => issue.file),
		['apps/web/src/lib/owned.ts'],
	);
});
