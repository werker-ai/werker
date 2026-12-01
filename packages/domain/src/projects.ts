/**
 * A project: the folder of files a piece of work keeps between runs.
 * A run starts with its project's files in /work and saves /work back
 * when a step finishes. See apps/site/src/content/docs/engineering/projects.md.
 */

/** What works in a project, or null once that was deleted. */
export type ProjectOwner = {
	kind: 'workflow' | 'agent' | 'factory' | 'run';
	id: string;
	name: string;
};

export type Project = {
	id: string;
	name: string;
	owner: ProjectOwner | null;
	/** The newest saved version; null until a run saves one. */
	head: string | null;
	file_count: number;
	size: number;
	created_at: string;
	updated_at: string;
};

/** One version of a project, and the run that saved it. */
export type ProjectSave = {
	id: string;
	run_id: string | null;
	commit_id: string;
	summary: string;
	file_count: number;
	size: number;
	created_at: string;
};

/** One file in a version of a project. */
export type ProjectFile = {
	path: string;
	size: number;
};

/**
 * Folders never saved with a project: what a package manager or a
 * tool can make again, and Werker's own folder in /work. A project's
 * own .gitignore leaves out more.
 */
export const project_excluded_folders = [
	'.werker',
	'.git',
	'node_modules',
	'.venv',
	'venv',
	'__pycache__',
	'.cache',
	'.npm',
	'.pnpm-store',
] as const;

/** The largest packed project a run can save or be given. */
export const max_project_bytes = 200 * 1024 * 1024;

/**
 * A sandbox path as a path in the project: `/work/src/a.js` and
 * `src/a.js` are both `src/a.js`. Null for a path outside /work.
 */
export function project_path(path: string): string | null {
	if (path.startsWith('/') && !path.startsWith('/work/')) return null;

	const parts = path
		.replace(/^\/work\//, '')
		.split('/')
		.filter((part) => part && part !== '.');

	if (!parts.length || parts.includes('..')) return null;

	return parts.join('/');
}
