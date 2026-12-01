import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import { expect, test } from 'vitest';
import { child_arguments, child_path } from './run.ts';

const run = promisify(execFile);

/** What code in the child's process may do, outside QuickJS. */
async function attempt(code: string) {
	const { stdout } = await run(
		process.execPath,
		[
			...child_arguments(child_path()).slice(0, -1),
			'--input-type=module',
			'--eval',
			`try { ${code}; console.log('allowed') } catch (e) { console.log(e.code ?? e.cause?.code ?? e.message) }`,
		],
		{ env: {} },
	);

	return stdout.trim();
}

test.each([
	[
		'read a file',
		'(await import("node:fs")).readFileSync("/etc/hostname")',
	],
	[
		'read Werker’s settings',
		`(await import("node:fs")).readFileSync(${JSON.stringify(resolve(import.meta.dirname, '../../../package.json'))})`,
	],
	[
		'write a file',
		'(await import("node:fs")).writeFileSync("/tmp/werker-script-test", "x")',
	],
	[
		'start a process',
		'(await import("node:child_process")).execSync("id")',
	],
	[
		'start a thread',
		'new (await import("node:worker_threads")).Worker("1", { eval: true })',
	],
])('the process cannot %s', async (_what, code) => {
	expect(await attempt(code)).toBe('ERR_ACCESS_DENIED');
});

test('the process has no environment', async () => {
	expect(
		await attempt(
			'if (Object.keys(process.env).length) throw new Error("some")',
		),
	).toBe('allowed');
});

// Node limits the network from 25; production runs 24. A script has none
// either way (run.test.ts): this is the layer outside it.
test.skipIf(Number(process.versions.node.split('.')[0]) < 25)(
	'the process cannot connect to anything',
	async () => {
		const server = createServer((_request, response) =>
			response.end(),
		).listen(0, '127.0.0.1');

		// SAFETY: a server listening on a port has an AddressInfo.
		const { port } = server.address() as AddressInfo;

		try {
			expect(
				await attempt(`await fetch("http://127.0.0.1:${port}")`),
			).toBe('ERR_ACCESS_DENIED');
		} finally {
			server.close();
		}
	},
);
