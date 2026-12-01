import { audit, short } from '#lib/server/audit.js';
import { db } from '#lib/server/db.js';
import {
	checked,
	found,
	membership_for,
} from '#lib/server/guards.js';
import { permitted_feed } from '#lib/server/live.js';
import { projects_dir } from '#lib/server/projects.js';
import { command, query } from '$app/server';
import {
	get_factory_project as core_get_factory_project,
	get_project as core_get_project,
	get_project_file as core_get_project_file,
	list_projects as core_list_projects,
	start_project_preview as core_start_project_preview,
	stop_project_preview as core_stop_project_preview,
	follow_project_preview,
} from '@werkerai/core';
import * as v from 'valibot';

const id = v.pipe(v.string(), v.uuid());

const version = v.optional(
	v.pipe(v.string(), v.regex(/^[0-9a-f]{40,64}$/)),
);

/**
 * A factory's project for its project card: the newest version, how
 * many there are and what the newest changed. `head` is only there so
 * a new version reads it again; null when there is no such project.
 */
export const get_factory_project = query(
	v.object({ id, head: v.nullable(v.string()) }),
	(input) => {
		const membership = membership_for('view:run');

		return core_get_factory_project(
			db,
			projects_dir,
			membership.workspace_id,
			input.id,
		);
	},
);

/** The active workspace's projects, the most recently saved first. */
export const get_projects = query(() => {
	const membership = membership_for('view:run');

	return core_list_projects(db, membership.workspace_id);
});

/** A project, its versions and the files of one of them. */
export const get_project = query(
	v.object({ id, version }),
	async (input) => {
		const membership = membership_for('view:run');

		return found(
			await core_get_project(
				db,
				projects_dir,
				membership.workspace_id,
				input.id,
				input.version,
			),
		);
	},
);

/**
 * One file of a project as text, to show in place. `text` is null for
 * a file that is missing, too large, or not text: download the
 * project to get it.
 */
export const get_project_file = query(
	v.object({ id, version, path: v.pipe(v.string(), v.minLength(1)) }),
	async (input) => {
		const membership = membership_for('view:run');

		const content = await core_get_project_file(
			db,
			projects_dir,
			membership.workspace_id,
			{
				project_id: input.id,
				path: input.path,
				version: input.version,
			},
		);

		// A zero byte means the file is not text.
		return {
			text:
				content && !content.includes(0) ? content.toString() : null,
		};
	},
);

/** A project as an audit event names it. */
const project_entity = (project_id: string) =>
	({
		type: 'project',
		id: project_id,
		label: short(project_id),
		role: 'primary',
	}) as const;

/**
 * Whether a version of a project can be started in a sandbox here,
 * and its newest preview, sent again whenever a preview of the
 * project changes: a worker starts it, so this is how its progress
 * and its address arrive.
 */
export const watch_project_preview = query.live(
	v.object({ id, version }),
	async function* (input) {
		const { values } = permitted_feed(
			'view:run',
			(workspace_id, options) =>
				follow_project_preview(
					db,
					workspace_id,
					{ project_id: input.id, version: input.version },
					options,
				),
		);

		for await (const view of values) yield view;
	},
);

/**
 * Asks a worker to start a version of a project in a sandbox of its
 * own. It returns at once: `watch_project_preview` shows how far the
 * worker has got. A version already waiting, starting or running is
 * not started twice.
 */
export const start_project_preview = command(
	v.object({ id, version }),
	async (input) => {
		const membership = membership_for('run:workflow');

		const asked = found(
			await checked(() =>
				core_start_project_preview(db, membership.workspace_id, {
					project_id: input.id,
					version: input.version,
				}),
			),
		);

		if (asked.created)
			await audit(membership.workspace_id, {
				action: 'project.preview_started',
				message: `Started a preview of project ${short(input.id)}.`,
				entities: [project_entity(input.id)],
				data: {
					preview_id: asked.preview.id,
					version: asked.preview.commit_id,
				},
			});
	},
);

/** Asks workers to stop a preview and delete its sandbox. */
export const stop_project_preview = command(
	id,
	async (preview_id) => {
		const membership = membership_for('run:workflow');

		const stopped = found(
			await core_stop_project_preview(
				db,
				membership.workspace_id,
				preview_id,
			),
		);

		await audit(membership.workspace_id, {
			action: 'project.preview_stopped',
			message: `Stopped a preview of project ${short(stopped.project_id)}.`,
			entities: [project_entity(stopped.project_id)],
			data: { preview_id, version: stopped.commit_id },
		});
	},
);
