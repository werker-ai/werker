import { check_file_result, check_file_script } from './files.ts';
import type { Sandbox } from './types.ts';

/**
 * Bytes sent or fetched by one command. A chunk travels as base64 in
 * the command or its output, so it stays far below what one argument
 * and one command's output may hold on every adapter.
 */
export const write_chunk_bytes = 48 * 1024;
export const read_chunk_bytes = 4 * 1024 * 1024;

const quote = (value: string) =>
	`'${value.replaceAll("'", `'\\''`)}'`;

async function run(sandbox: Pick<Sandbox, 'shell'>, command: string) {
	const result = await sandbox.shell(command);

	if (result.exit_code !== 0)
		throw new Error(
			`The sandbox could not move a file (exit ${result.exit_code}): ${result.stderr.trim() || result.stdout.trim()}`,
		);

	return result.stdout;
}

/**
 * Writes a file of any size into a sandbox, creating its folder. It
 * is written beside its final path and moved there when every byte
 * has arrived, so a reader never sees half a file.
 *
 * Use the adapter's bulk upload when available; shell-only sandboxes
 * fall back to one command per chunk.
 */
export async function write_sandbox_file(
	sandbox: Pick<Sandbox, 'shell' | 'upload'>,
	path: string,
	content: Buffer,
) {
	const part = quote(`${path}.part`);

	await run(
		sandbox,
		`mkdir -p "$(dirname ${quote(path)})" && : > ${part}`,
	);

	if (sandbox.upload && content.length > write_chunk_bytes)
		await sandbox.upload(`${path}.part`, content);
	else
		for (
			let offset = 0;
			offset < content.length;
			offset += write_chunk_bytes
		) {
			const chunk = content
				.subarray(offset, offset + write_chunk_bytes)
				.toString('base64');

			await run(
				sandbox,
				`printf '%s' '${chunk}' | base64 -d >> ${part}`,
			);
		}

	await run(
		sandbox,
		`[ "$(wc -c < ${part})" -eq ${content.length} ] && mv ${part} ${quote(path)}`,
	);
}

/**
 * Reads a file under /work of any size up to `max_bytes`, 4 MB a
 * command. `Sandbox.read_file` returns a file in one command's
 * output, which caps it; this is for what may be larger, such as a
 * project's bundle. Throws the same messages for a file that is
 * missing, outside /work, a directory or too large.
 */
export async function read_sandbox_file(
	sandbox: Pick<Sandbox, 'shell'>,
	path: string,
	max_bytes: number,
) {
	const checked = await sandbox.shell(
		`sh -c ${quote(check_file_script)} sh ${quote(path)} ${max_bytes}`,
	);

	check_file_result(path, max_bytes, checked);

	const resolved = checked.stdout.trim();

	const size = Number(
		(await run(sandbox, `stat -c %s -- ${quote(resolved)}`)).trim(),
	);

	const chunks: Buffer[] = [];

	for (let offset = 0; offset < size; offset += read_chunk_bytes) {
		const encoded = await run(
			sandbox,
			`dd if=${quote(resolved)} bs=${read_chunk_bytes} skip=${offset / read_chunk_bytes} count=1 2>/dev/null | base64 | tr -d '\\n'`,
		);

		chunks.push(Buffer.from(encoded, 'base64'));
	}

	const content = Buffer.concat(chunks);

	if (content.length !== size)
		throw new Error(
			`${path} changed while it was read: expected ${size} bytes, got ${content.length}.`,
		);

	return { path: resolved, content };
}
