import assert from 'node:assert/strict';
import { test } from 'node:test';
import { define_tool_lines } from './registry.ts';

const file = 'packages/runtime/src/example.ts';

await test('rejects every way of reaching defineTool', () => {
	for (const source of [
		"import { defineTool } from '@earendil-works/pi-durable';",
		"import { defineTool as make } from '@earendil-works/pi-durable';",
		"import * as pi from '@earendil-works/pi-durable';\nexport const tool = pi.defineTool;",
	])
		assert.equal(define_tool_lines(file, source).length, 1, source);
});

await test('allows define_tool and unrelated names', () => {
	for (const source of [
		"import { define_tool } from './tool.ts';\nexport const tool = define_tool;",
		"export const label = 'defineTool';",
		"import { defineExtension } from '@earendil-works/pi-durable';",
	])
		assert.deepEqual(define_tool_lines(file, source), [], source);
});

await test('reports the line', () => {
	assert.deepEqual(
		define_tool_lines(
			file,
			"import { str } from '@earendil-works/pi-schema';\nimport { defineTool } from '@earendil-works/pi-durable';",
		),
		[2],
	);
});
