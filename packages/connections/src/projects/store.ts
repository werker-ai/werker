import type { ProjectFile } from '@werkerai/domain';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * Projects on disk: one bare Git repository for each, under
 * `<dir>/<workspace>/<project>.git`. Only the worker writes; the web app
 * reads. A version is a commit, and what a run packed in its sandbox
 * (a gzipped tar of /work) is unpacked and committed here, so a
 * sandbox needs tar and not Git. See apps/site/src/content/docs/engineering/projects.md.
 */
export type ProjectLocation = {
	/** The folder every project is kept under. */
	dir: string;
	workspace_id: string;
	project_id: string;
};

const uuid =
	/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const commit = /^[0-9a-f]{40,64}$/;

/** The project's repository; the IDs are checked, as they name folders. */
function repository({
	dir,
	workspace_id,
	project_id,
}: ProjectLocation) {
	if (!uuid.test(workspace_id) || !uuid.test(project_id))
		throw new Error('Not a project.');

	return join(dir, workspace_id, `${project_id}.git`);
}

function checked(version: string) {
	if (!commit.test(version))
		throw new Error('Not a project version.');

	return version;
}

/** Git, untouched by the machine's own Git settings. */
const git_env = {
	GIT_CONFIG_GLOBAL: '/dev/null',
	GIT_CONFIG_NOSYSTEM: '1',
	GIT_AUTHOR_NAME: 'Werker',
	GIT_AUTHOR_EMAIL: 'werker@localhost',
	GIT_COMMITTER_NAME: 'Werker',
	GIT_COMMITTER_EMAIL: 'werker@localhost',
};

/** Runs a program to its end and returns what it printed. */
function run(
	program: string,
	args: readonly string[],
	options: { env?: Record<string, string>; input?: Buffer } = {},
) {
	return new Promise<Buffer>((resolve, reject) => {
		const child = spawn(program, args, {
			env: {
				PATH: process.env.PATH ?? '',
				...git_env,
				...options.env,
			},
			stdio: ['pipe', 'pipe', 'pipe'],
		});

		const out: Buffer[] = [];
		const problems: Buffer[] = [];

		child.stdout.on('data', (chunk: Buffer) => out.push(chunk));
		child.stderr.on('data', (chunk: Buffer) => problems.push(chunk));
		child.on('error', reject);
		child.on('close', (code) => {
			if (code === 0) return resolve(Buffer.concat(out));

			reject(
				new Error(
					`${program} ${args[0] ?? ''} failed (exit ${code}): ${Buffer.concat(problems).toString().trim()}`,
				),
			);
		});
		// A program that exits early closes its input: not an error here.
		child.stdin.on('error', () => {});
		child.stdin.end(options.input);
	});
}

const git = (
	repo: string,
	args: readonly string[],
	options: { env?: Record<string, string>; input?: Buffer } = {},
) =>
	run('git', args, {
		...options,
		env: { GIT_DIR: repo, ...options.env },
	});

/** How many files a version has, and their total size. */
async function measure(repo: string, version: string) {
	const files = await listed(repo, version);

	return {
		file_count: files.length,
		size: files.reduce((sum, file) => sum + file.size, 0),
	};
}

async function listed(repo: string, version: string) {
	const out = await git(repo, ['ls-tree', '-r', '-l', '-z', version]);

	return out
		.toString()
		.split('\0')
		.filter(Boolean)
		.map((line): ProjectFile => {
			const tab = line.indexOf('\t');
			const size = Number(line.slice(0, tab).split(/\s+/).at(-1));

			// A symbolic link or submodule has no size of its own.
			return {
				path: line.slice(tab + 1),
				size: Number.isFinite(size) ? size : 0,
			};
		});
}

export type SavedVersion = {
	commit_id: string;
	/** False when the files are exactly the parent's: nothing was saved. */
	changed: boolean;
	file_count: number;
	size: number;
};

/** Makes the project's repository on its first save. */
async function ensure_repository(location: ProjectLocation) {
	const repo = repository(location);

	await mkdir(join(location.dir, location.workspace_id), {
		recursive: true,
	});

	if (!(await stat(repo).catch(() => null)))
		await run('git', [
			'init',
			'--quiet',
			'--bare',
			'-b',
			'main',
			repo,
		]);

	return repo;
}

/**
 * Unpacks a packed folder into `work` and writes it to the repository
 * as a tree. A fresh index is used: the tree is exactly the folder,
 * so a file the run deleted is gone from it.
 */
async function written_tree(
	repo: string,
	work: string,
	archive: Buffer,
) {
	const tree = join(work, 'tree');

	await mkdir(tree);
	await run(
		'tar',
		[
			'-xzf',
			'-',
			'-C',
			tree,
			'--no-same-owner',
			'--no-same-permissions',
		],
		{ input: archive },
	);

	const env = {
		GIT_WORK_TREE: tree,
		GIT_INDEX_FILE: join(work, 'index'),
	};

	await git(repo, ['add', '--all'], { env });

	return (await git(repo, ['write-tree'], { env })).toString().trim();
}

/**
 * Commits a packed folder (a gzipped tar) as a version built on
 * `parent`. The version is kept under the run's own name, so it is
 * never lost; `advance_project` makes it the project's newest once
 * the database has accepted it.
 */
export async function save_project_version(
	location: ProjectLocation,
	input: {
		run_id: string;
		parent: string | null;
		archive: Buffer;
		message: string;
	},
): Promise<SavedVersion> {
	if (!uuid.test(input.run_id)) throw new Error('Not a run.');

	const parent = input.parent && checked(input.parent);
	const repo = await ensure_repository(location);
	const work = await mkdtemp(join(tmpdir(), 'werker-project-'));

	try {
		const tree = await written_tree(repo, work, input.archive);

		const before = parent
			? (await git(repo, ['rev-parse', `${parent}^{tree}`]))
					.toString()
					.trim()
			: null;

		if (parent && before === tree)
			return {
				commit_id: parent,
				changed: false,
				...(await measure(repo, parent)),
			};

		const commit_id = (
			await git(repo, [
				'commit-tree',
				tree,
				...(parent ? ['-p', parent] : []),
				'-m',
				input.message || 'Saved by a run',
			])
		)
			.toString()
			.trim();

		await git(repo, [
			'update-ref',
			`refs/runs/${input.run_id}`,
			commit_id,
		]);

		return {
			commit_id,
			changed: true,
			...(await measure(repo, commit_id)),
		};
	} finally {
		await rm(work, { recursive: true, force: true });
	}
}

/**
 * Joins a run's version with a newer one another run saved meanwhile,
 * when the two changed different things. Null when both changed the
 * same lines: the run's version stays under its own name.
 */
export async function merge_project_versions(
	location: ProjectLocation,
	input: { newest: string; saved: string; message: string },
): Promise<SavedVersion | null> {
	const repo = repository(location);
	const newest = checked(input.newest);
	const saved = checked(input.saved);

	const merged = await git(repo, [
		'merge-tree',
		'--write-tree',
		'--allow-unrelated-histories',
		newest,
		saved,
	]).catch(() => null);

	if (!merged) return null;

	const tree = merged.toString().split('\n')[0] ?? '';

	const commit_id = (
		await git(repo, [
			'commit-tree',
			tree,
			'-p',
			newest,
			'-p',
			saved,
			'-m',
			input.message || 'Saved by a run',
		])
	)
		.toString()
		.trim();

	return {
		commit_id,
		changed: true,
		...(await measure(repo, commit_id)),
	};
}

/** Makes a saved version the project's newest. */
export async function advance_project(
	location: ProjectLocation,
	commit_id: string,
) {
	await git(repository(location), [
		'update-ref',
		'refs/heads/main',
		checked(commit_id),
	]);
}

/** A version packed for a sandbox (`tar.gz`) or a download (`zip`). */
export async function pack_project(
	location: ProjectLocation,
	version: string,
	format: 'tar.gz' | 'zip',
) {
	return git(repository(location), [
		'archive',
		`--format=${format}`,
		checked(version),
	]);
}

/** Every file in a version, by path. */
export async function list_project_files(
	location: ProjectLocation,
	version: string,
): Promise<ProjectFile[]> {
	return listed(repository(location), checked(version));
}

/**
 * One file of a version. Null when the version has no such file or it
 * is larger than `max_bytes`.
 */
export async function read_project_file(
	location: ProjectLocation,
	version: string,
	path: string,
	max_bytes: number,
): Promise<Buffer | null> {
	const repo = repository(location);
	const files = await listed(repo, checked(version));
	const file = files.find((entry) => entry.path === path);

	if (!file || file.size > max_bytes) return null;

	return git(repo, ['cat-file', 'blob', `${version}:${path}`]);
}

/** How a file differs in a version from the one before it. */
export type ChangedFile = {
	path: string;
	change: 'added' | 'modified' | 'deleted';
};

const changes = new Map<string, ChangedFile['change']>([
	['A', 'added'],
	['D', 'deleted'],
]);

/**
 * The files a version added, changed or removed against the version
 * before it; every file when it is the first. Renames show as a file
 * removed and one added.
 */
export async function changed_project_files(
	location: ProjectLocation,
	version: string,
): Promise<ChangedFile[]> {
	const out = await git(repository(location), [
		'diff-tree',
		'-r',
		'--root',
		'--no-commit-id',
		'--no-renames',
		'--name-status',
		'-z',
		checked(version),
	]);

	const fields = out.toString().split('\0').filter(Boolean);
	const files: ChangedFile[] = [];

	for (let index = 0; index + 1 < fields.length; index += 2) {
		const status = fields[index]!.charAt(0);
		const path = fields[index + 1]!;

		files.push({ path, change: changes.get(status) ?? 'modified' });
	}

	return files;
}

/** Removes the project's repository, with every version in it; nothing to do when it is not there. */
export async function remove_project(location: ProjectLocation) {
	await rm(repository(location), { recursive: true, force: true });
}
