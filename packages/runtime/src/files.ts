import type { Sandbox } from '@werkerai/connections';
import type { StepFileInput } from '@werkerai/db';

/** Most a step can keep: per file, and files per step. */
export const max_file_bytes = 10 * 1024 * 1024;
export const max_step_files = 20;

const media_types = new Map([
	['csv', 'text/csv'],
	['tsv', 'text/tab-separated-values'],
	['txt', 'text/plain'],
	['log', 'text/plain'],
	['md', 'text/markdown'],
	['json', 'application/json'],
	['jsonl', 'application/x-ndjson'],
	['xml', 'application/xml'],
	['yaml', 'application/yaml'],
	['yml', 'application/yaml'],
	['html', 'text/html'],
	['htm', 'text/html'],
	['svg', 'image/svg+xml'],
	['png', 'image/png'],
	['jpg', 'image/jpeg'],
	['jpeg', 'image/jpeg'],
	['gif', 'image/gif'],
	['webp', 'image/webp'],
	['pdf', 'application/pdf'],
	['zip', 'application/zip'],
	['gz', 'application/gzip'],
	['tar', 'application/x-tar'],
	['js', 'text/javascript'],
	['ts', 'text/plain'],
	['py', 'text/x-python'],
	['sql', 'application/sql'],
	['sh', 'text/x-shellscript'],
]);

/** A media type from a file name's extension; unknown is binary. */
export function media_type_for(name: string) {
	const extension = name.toLowerCase().split('.').at(-1) ?? '';

	return media_types.get(extension) ?? 'application/octet-stream';
}

/**
 * Reads the files a step listed out of its run's sandbox. Throws a
 * message the model can act on: too many files, no sandbox, or a file
 * that is missing, outside /work or too large.
 */
export async function read_step_files(
	sandbox: Sandbox | null,
	paths: readonly string[],
): Promise<StepFileInput[]> {
	if (!paths.length) return [];

	if (!sandbox) {
		throw new Error(
			'This run has no sandbox, so it has no files to keep. Put the result in the summary instead.',
		);
	}

	if (paths.length > max_step_files) {
		throw new Error(
			`A step can keep at most ${max_step_files} files; ${paths.length} were listed.`,
		);
	}

	const files: StepFileInput[] = [];

	for (const path of paths) {
		const read = await sandbox.read_file(path, max_file_bytes);
		const name = read.path.split('/').at(-1) ?? read.path;
		files.push({
			path: read.path,
			name,
			media_type: media_type_for(name),
			content: read.content,
		});
	}

	return files;
}
