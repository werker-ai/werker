import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as v from 'valibot';
import { expect, test } from 'vitest';
import { upload } from './exec.ts';

test('a large Docker Cloud upload batches arguments without changing the bytes', async () => {
	const dir = mkdtempSync(join(tmpdir(), 'werker-upload-'));
	const path = join(dir, "it's a file");
	const content = randomBytes(10 * 1024 * 1024);
	let calls = 0;

	try {
		await upload(
			async (_remote, _path, _method, body) => {
				const { cmd } = v.parse(
					v.object({ cmd: v.array(v.string()) }),
					body,
				);

				execFileSync(cmd[0]!, cmd.slice(1));
				calls++;

				return Response.json({});
			},
			{ name: 'fixture' },
			path,
			content,
		);
		expect(readFileSync(path).equals(content)).toBe(true);
		expect(calls).toBeLessThan(20);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});
