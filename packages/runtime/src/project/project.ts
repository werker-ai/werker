import {
	advance_project,
	list_project_files,
	merge_project_versions,
	pack_project,
	read_sandbox_file,
	save_project_version,
	write_sandbox_file,
	type ProjectLocation,
	type Sandbox,
} from '@werkerai/connections';
import {
	ensure_run_project,
	find_run_project,
	record_project_save,
	type RunProject,
} from '@werkerai/db';
import {
	max_project_bytes,
	preview_file,
	project_excluded_folders,
} from '@werkerai/domain';
import type { RunScope } from '../run/scope.ts';
import { write_attachments } from './attachments.ts';
import type { SavedProject } from './files.ts';

/**
 * What a step is told about the file a preview starts the project
 * from (apps/site/src/content/docs/engineering/projects.md).
 */
export const preview_note = `When the project is something a person can open in a browser (a site, a web app or a server), keep a file ${preview_file} at the top of /work that says how to start it, and keep it right as the project changes: {"install": "<command that installs what it needs, or leave out>", "start": "<command that starts it and keeps running>", "port": <the port it listens on>}. The start command must listen on 0.0.0.0, not only localhost, and accept requests for any host name, because the person opens it at another address. Leave the file out when there is nothing to open.`;

/** What a step is told about its working folder. */
const project_note = `Your working folder /work is this work’s project. It starts with the files earlier runs saved, and everything in /work when you finish a step is saved for the next run. Folders that can be made again, such as node_modules, are not saved.\n\n${preview_note}`;

/**
 * What the generator is told about /work, so each plan says what the
 * project holds after a run and nothing else is left in it.
 */
export const project_plan_note = `Files under /work are this work’s project: a run starts with the files earlier runs saved, and everything left in /work when a step finishes is saved for the next run. Decide what the project should hold after a run (for example a report per run and a file recording what was already done) and name those paths in the steps’ instructions. Have steps put downloads and other files nothing later needs in /tmp, not /work.`;

/**
 * The files in a run's project now, for the generator: none when what
 * the run works for has saved nothing yet.
 */
export async function run_project_files(scope: RunScope) {
	const project = await find_run_project(
		scope.db,
		scope.workspace_id,
		scope.run_id,
	);

	if (!project?.head) return [];

	return list_project_files(
		project_location(scope)(project.id),
		project.head,
	);
}

/** Where a workspace's projects are kept, by project. */
const project_location =
	(scope: RunScope) =>
	(project_id: string): ProjectLocation => ({
		dir: scope.projects_dir,
		workspace_id: scope.workspace_id,
		project_id,
	});

/** What a step is told about its sandbox: its image, then its project. */
export const sandbox_note = (image_note: string | null) =>
	[image_note, project_note].filter(Boolean).join('\n\n');

/** Werker's own folder in /work: never part of the project. */
const own = '/work/.werker';

/** Where the sandbox records which version /work was loaded from. */
const marker = `${own}/version`;

const excludes = project_excluded_folders
	.map((folder) => `--exclude=${folder}`)
	.join(' ');

/** Packs /work, leaving out what is never saved; prints nothing. */
const pack_script = `mkdir -p ${own} && cd /work && tar -czf ${own}/out.tgz ${excludes} .`;

/** Prints one name when /work holds anything besides Werker's folder. */
const any_file_script = `ls -A /work 2>/dev/null | grep -v -x .werker | head -n 1`;

async function shell(sandbox: Sandbox, command: string) {
	const result = await sandbox.shell(command);

	if (result.exit_code !== 0)
		throw new Error(
			`exit ${result.exit_code}: ${result.stderr.trim() || result.stdout.trim()}`,
		);

	return result.stdout.trim();
}

/** A run's sandbox with its project in /work, and how to save it back. */
export type ProjectSandbox = {
	sandbox: Sandbox;
	/**
	 * Saves /work as the project's next version, with `summary` as
	 * what changed, and returns the version with its files. Null when
	 * /work is empty and there is no project yet, or when this worker
	 * ran no command in the sandbox and the save is not `required`.
	 * A failure is logged and never fails the step, unless the save is
	 * `required` (the step listed files): then it is thrown.
	 */
	save(
		summary: string,
		required: boolean,
	): Promise<SavedProject | null>;
};

/** What loading and saving a run's project need. */
type ProjectRun = {
	scope: RunScope;
	sandbox: Sandbox;
	say: (text: string) => void;
	location: (project_id: string) => ProjectLocation;
};

/**
 * Unpacks the project's newest version into /work, unless the run has
 * no project yet or the sandbox already holds one (a run picked up
 * again).
 */
async function load_project({
	scope,
	sandbox,
	say,
	location,
}: ProjectRun) {
	const project = await find_run_project(
		scope.db,
		scope.workspace_id,
		scope.run_id,
	);

	if (!project?.head) return;

	if (await shell(sandbox, `cat ${marker} 2>/dev/null || true`))
		return;

	const bytes = await unpack_version(
		sandbox,
		location(project.id),
		project.head,
	);

	say(`Loaded the project into /work (${bytes} bytes packed).`);
}

/**
 * Unpacks one version of a project into a sandbox's /work and records
 * there which version it is. Returns the packed size in bytes.
 */
export async function unpack_version(
	sandbox: Sandbox,
	at: ProjectLocation,
	version: string,
) {
	const archive = await pack_project(at, version, 'tar.gz');

	await write_sandbox_file(sandbox, `${own}/in.tgz`, archive);
	await shell(
		sandbox,
		`cd /work && tar -xzf ${own}/in.tgz && rm ${own}/in.tgz && printf '%s' ${version} > ${marker}`,
	);

	return archive.length;
}

/** /work packed, and the version it was loaded from (null: none). */
async function packed_work(sandbox: Sandbox) {
	const parent =
		(await shell(sandbox, `cat ${marker} 2>/dev/null || true`)) ||
		null;

	if (!parent && !(await shell(sandbox, any_file_script)))
		return null;

	await shell(sandbox, pack_script);

	const packed = await read_sandbox_file(
		sandbox,
		'.werker/out.tgz',
		max_project_bytes,
	);

	return { parent, archive: packed.content };
}

/**
 * Makes a saved version the project's newest. When another run saved
 * meanwhile, the two versions are joined if they changed different
 * things; if not, this run's version is kept under the run's own name
 * and the project is left as it was.
 */
async function publish_version(
	{ scope, sandbox, say, location }: ProjectRun,
	project: RunProject,
	own: { commit_id: string; parent: string | null; message: string },
) {
	const at = location(project.id);
	const kept = `This run’s files are kept as version ${own.commit_id.slice(0, 8)}.`;

	const version =
		project.head && project.head !== own.parent
			? await merge_project_versions(at, {
					newest: project.head,
					saved: own.commit_id,
					message: own.message,
				})
			: await measured(at, own.commit_id);

	if (!version)
		return say(
			`Not saved to the project: another run changed the same files meanwhile. ${kept}`,
		);

	const recorded = await record_project_save(
		scope.db,
		scope.workspace_id,
		{
			project_id: project.id,
			run_id: scope.run_id,
			parent: project.head,
			commit_id: version.commit_id,
			summary: own.message,
			file_count: version.file_count,
			size: version.size,
		},
	);

	if (!recorded)
		return say(
			`Not saved to the project: another run saved at the same moment. ${kept}`,
		);

	await advance_project(at, version.commit_id);
	// What /work holds, whatever it was joined with.
	await shell(sandbox, `printf '%s' ${own.commit_id} > ${marker}`);
	say(
		`Saved the project: ${version.file_count} files, version ${version.commit_id.slice(0, 8)}.`,
	);
}

/** A version's files, counted and sized. */
async function measured(at: ProjectLocation, commit_id: string) {
	const files = await list_project_files(at, commit_id);

	return {
		commit_id,
		file_count: files.length,
		size: files.reduce((sum, file) => sum + file.size, 0),
	};
}

/**
 * Saves /work as a version of the run's project and returns it, with
 * its files. Null when /work is empty and there is no project yet.
 */
async function save_project(
	run: ProjectRun,
	summary: string,
): Promise<SavedProject | null> {
	const { db, workspace_id, run_id } = run.scope;
	const work = await packed_work(run.sandbox);

	if (!work) return null;

	const project = await ensure_run_project(db, workspace_id, run_id);

	if (!project) return null;

	const at = run.location(project.id);
	const message = summary.trim().slice(0, 2000);

	const own = await save_project_version(at, {
		run_id,
		...work,
		message,
	});

	if (own.changed)
		await publish_version(run, project, {
			commit_id: own.commit_id,
			parent: work.parent,
			message,
		});

	return {
		project_id: project.id,
		commit_id: own.commit_id,
		files: await list_project_files(at, own.commit_id),
	};
}

const reason = (cause: unknown) =>
	cause instanceof Error ? cause.message : String(cause);

/**
 * Gives a run's sandbox the run's project. Before the sandbox's first
 * command its project's newest version is unpacked into /work. `save`
 * packs /work and commits it to the project, which is made on its
 * first save.
 *
 * The version /work started from is kept in the sandbox, so a save
 * knows what it was built on after a worker restart too.
 */
export function project_sandbox(
	scope: RunScope,
	sandbox: Sandbox,
): ProjectSandbox {
	const run: ProjectRun = {
		scope,
		sandbox,
		say: (text) => scope.events.record('project', text),
		location: project_location(scope),
	};

	let loading: Promise<void> | undefined;
	let used = false;

	/** Loaded once; a failed load is tried again on the next command. */
	const loaded = () => {
		used = true;
		// The project first, then what was attached on top of it.
		loading ??= load_project(run)
			.then(() => write_attachments(scope, sandbox))
			.catch((cause: unknown) => {
				loading = undefined;
				throw new Error(
					`The project could not be loaded into the sandbox: ${reason(cause)}`,
				);
			});

		return loading;
	};

	return {
		sandbox: {
			get name() {
				return sandbox.name;
			},
			refresh_grant: (grant) => sandbox.refresh_grant(grant),
			async shell(command, signal) {
				await loaded();

				return sandbox.shell(command, signal);
			},
			async read_file(path, max_bytes) {
				await loaded();

				return sandbox.read_file(path, max_bytes);
			},
			preview: (port, seconds) => sandbox.preview(port, seconds),
			stop: () => sandbox.stop(),
			destroy: () => sandbox.destroy(),
		},
		async save(summary, required) {
			if (!used && !required) return null;

			const saving = save_project(run, summary);

			// Files the step listed need the version: the step is told.
			if (required) return saving;

			return saving.catch((cause: unknown) => {
				run.say(`The project could not be saved: ${reason(cause)}`);

				return null;
			});
		},
	};
}

/**
 * A run's sandbox with its project, as the rest of the run uses it:
 * the same sandbox when the run has none.
 */
export function with_project<T extends { sandbox: Sandbox | null }>(
	scope: RunScope,
	opened: T,
) {
	const project = opened.sandbox
		? project_sandbox(scope, opened.sandbox)
		: null;

	return {
		...opened,
		sandbox: project?.sandbox ?? null,
		save_project: project
			? (summary: string, required: boolean) =>
					project.save(summary, required)
			: undefined,
	};
}
