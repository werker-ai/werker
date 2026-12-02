import type { StepFileInput } from '@werkerai/db';
import { project_path, type ProjectFile } from '@werkerai/domain';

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

/** The version of a run's project a step's files are read from. */
export type SavedProject = {
	project_id: string;
	commit_id: string;
	files: readonly ProjectFile[];
};

/**
 * The files a step listed, as files of the version of its project
 * that was just saved. Throws a message the model can act on: no
 * sandbox, or a file that is not in the project (missing, outside
 * /work, or in a folder that is never saved).
 */
export function step_files(
	paths: readonly string[],
	saved: SavedProject | null,
): StepFileInput[] {
	if (!paths.length) return [];

	if (!saved) {
		throw new Error(
			'This run has no files in /work, so it has no files to keep. Put the result in the summary instead.',
		);
	}

	return paths.map((path) => {
		const inside = project_path(path);
		const file = saved.files.find((entry) => entry.path === inside);

		if (!file) {
			throw new Error(
				`${path} is not a file under /work, or it is in a folder that is not saved (such as node_modules) or that .gitignore leaves out.`,
			);
		}

		const name = file.path.split('/').at(-1) ?? file.path;

		return {
			path: `/work/${file.path}`,
			name,
			media_type: media_type_for(name),
			size: file.size,
			project_id: saved.project_id,
			commit_id: saved.commit_id,
		};
	});
}
