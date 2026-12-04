import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import {
	mkdtemp,
	readFile,
	rm,
	stat,
	writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import {
	read_chunk_bytes,
	read_sandbox_file,
	write_chunk_bytes,
	write_sandbox_file,
} from './transfer.ts';
import type { ShellResult } from './types.ts';

let dir: string;

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), 'werker-transfer-'));
});

afterEach(async () => {
	await rm(dir, { recursive: true, force: true });
});

/** A sandbox whose commands run in this machine's own shell. */
function local() {
	const commands: string[] = [];

	const shell = (command: string) =>
		new Promise<ShellResult>((resolve) => {
			commands.push(command);
			execFile(
				'sh',
				['-c', command],
				{ maxBuffer: 64 * 1024 * 1024 },
				(error, stdout, stderr) =>
					resolve({
						stdout,
						stderr,
						// A command that ran and failed; these tests have no other kind.
						exit_code: error ? 1 : 0,
					}),
			);
		});

	return { shell, commands };
}

test('a file larger than one chunk arrives byte for byte', async () => {
	const sandbox = local();
	const content = randomBytes(write_chunk_bytes * 2 + 123);
	const path = join(dir, "it's a folder", 'in.bundle');

	await write_sandbox_file(sandbox, path, content);

	expect((await readFile(path)).equals(content)).toBe(true);
	// One command to start, three chunks, one to check and move.
	expect(sandbox.commands).toHaveLength(5);
	await expect(stat(`${path}.part`)).rejects.toThrow();
});

test('bulk upload uses the temporary file and preserves its contents', async () => {
	const sandbox = local();
	const content = randomBytes(write_chunk_bytes * 3);
	const path = join(dir, 'bulk');
	await write_sandbox_file(
		{ ...sandbox, upload: writeFile },
		path,
		content,
	);
	expect(await readFile(path)).toEqual(content);
	expect(sandbox.commands).toHaveLength(2);
});

test('an empty file is written', async () => {
	const path = join(dir, 'empty');

	await write_sandbox_file(local(), path, Buffer.alloc(0));

	expect((await stat(path)).size).toBe(0);
});

test('a write the sandbox refuses says why', async () => {
	await expect(
		write_sandbox_file(
			{
				shell: async () => ({
					stdout: '',
					stderr: 'No space left on device',
					exit_code: 1,
				}),
			},
			'/work/a',
			Buffer.from('a'),
		),
	).rejects.toThrow('No space left on device');
});

/** A sandbox holding one file under /work, answering the read commands. */
function holding(content: Buffer) {
	const reads: number[] = [];

	const shell = async (command: string): Promise<ShellResult> => {
		const ok = (stdout: string) => ({
			stdout,
			stderr: '',
			exit_code: 0,
		});

		if (command.startsWith('sh -c')) return ok('/work/out.bundle\n');

		if (command.startsWith('stat')) return ok(`${content.length}\n`);

		const skip = Number(/skip=(\d+)/.exec(command)?.[1]);

		reads.push(skip);

		return ok(
			content
				.subarray(
					skip * read_chunk_bytes,
					(skip + 1) * read_chunk_bytes,
				)
				.toString('base64'),
		);
	};

	return { shell, reads };
}

test('a file larger than one chunk is read whole, in order', async () => {
	const content = randomBytes(read_chunk_bytes * 2 + 7);
	const sandbox = holding(content);

	const file = await read_sandbox_file(
		sandbox,
		'out.bundle',
		64 * 1024 * 1024,
	);

	expect(file.path).toBe('/work/out.bundle');
	expect(file.content.equals(content)).toBe(true);
	expect(sandbox.reads).toEqual([0, 1, 2]);
});

test('a file over the limit is refused with its size', async () => {
	await expect(
		read_sandbox_file(
			{
				shell: async () => ({
					stdout: '900\n',
					stderr: '',
					exit_code: 6,
				}),
			},
			'big.bundle',
			100,
		),
	).rejects.toThrow('big.bundle is 900 bytes');
});
