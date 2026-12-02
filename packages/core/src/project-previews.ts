import { sandbox_adapters } from '@werkerai/connections';
import {
	latest_project_preview,
	project_previews_channel,
	read_instance_settings,
	request_project_preview,
	request_project_preview_stop,
	type Db,
} from '@werkerai/db';
import {
	preview_lifetime_ms,
	type InstanceSettingsView,
	type PreviewSupport,
	type ProjectPreview,
	type ProjectPreviewView,
} from '@werkerai/domain';
import { project_version } from './projects.ts';
import { wakes } from './feeds/wakes.ts';

/**
 * Whether a project can be started on this instance: it needs
 * sandboxes, on a provider that gives a sandbox's port an address of
 * its own. Docker with gVisor on the operator's host does not.
 */
export function preview_support(
	settings: Pick<
		InstanceSettingsView,
		'sandbox_host' | 'sandbox_adapter'
	>,
): PreviewSupport {
	if (!settings.sandbox_host)
		return { available: false, reason: 'no_sandboxes' };

	return sandbox_adapters[settings.sandbox_adapter].previews
		? { available: true }
		: { available: false, reason: 'adapter' };
}

/**
 * Whether the version of a project can be previewed here, and its
 * newest preview. `version` is one of the project's saved versions;
 * its newest when left out. Undefined when the workspace has no such
 * project or version.
 */
export async function get_project_preview(
	db: Db,
	workspace_id: string,
	input: { project_id: string; version?: string | undefined },
): Promise<ProjectPreviewView | undefined> {
	const commit_id = await project_version(
		db,
		workspace_id,
		input.project_id,
		input.version,
	);

	if (!commit_id) return undefined;

	return {
		support: preview_support(await read_instance_settings(db)),
		preview:
			(await latest_project_preview(
				db,
				workspace_id,
				input.project_id,
				commit_id,
			)) ?? null,
	};
}

/**
 * Asks a worker to start a version of a project in a sandbox of its
 * own. Nothing is started here: the request is a row a worker claims,
 * and `follow_project_preview` shows how far it has got. A version
 * that already has a preview waiting, starting or running gets that
 * one (`created` false). Throws a TypeError, safe to show, when the
 * instance cannot preview. Undefined when the workspace has no such
 * project or version.
 */
export async function start_project_preview(
	db: Db,
	workspace_id: string,
	input: { project_id: string; version?: string | undefined },
): Promise<
	{ preview: ProjectPreview; created: boolean } | undefined
> {
	const commit_id = await project_version(
		db,
		workspace_id,
		input.project_id,
		input.version,
	);

	if (!commit_id) return undefined;

	const support = preview_support(await read_instance_settings(db));

	if (!support.available)
		throw new TypeError(
			support.reason === 'no_sandboxes'
				? 'This instance has no sandboxes, so a project cannot be started.'
				: 'Sandboxes on this instance run on a Docker host, which has no address a preview can be opened at.',
		);

	return request_project_preview(db, workspace_id, {
		project_id: input.project_id,
		commit_id,
		lifetime_ms: preview_lifetime_ms,
	});
}

/**
 * Asks workers to stop a preview and delete its sandbox. Gives the
 * preview's project and version; undefined when the workspace has no
 * such preview, or it has already ended.
 */
export function stop_project_preview(
	db: Db,
	workspace_id: string,
	preview_id: string,
) {
	return request_project_preview_stop(db, workspace_id, preview_id);
}

/**
 * The preview of one version of a project, read again each time a
 * preview of that project changes, and sent when it differs from the
 * last. Ends when `signal` aborts, or at once when the workspace has no
 * such project or version.
 */
export async function* follow_project_preview(
	db: Db,
	workspace_id: string,
	input: { project_id: string; version?: string | undefined },
	options: { signal?: AbortSignal; fallback_ms?: number } = {},
): AsyncGenerator<ProjectPreviewView, void, void> {
	const woken_by = `${workspace_id}:${input.project_id}`;
	let last: string | undefined;

	const changes = wakes(
		(wake) =>
			db.listen(project_previews_channel, (payload) => {
				if (payload === undefined || payload === woken_by) wake();
			}),
		options,
	);

	for await (const _ of changes) {
		const view = await get_project_preview(db, workspace_id, input);

		if (!view) return;

		const snapshot = JSON.stringify(view);

		if (snapshot === last) continue;
		last = snapshot;
		yield view;
	}
}
