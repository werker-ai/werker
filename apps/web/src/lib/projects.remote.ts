import { db } from '#lib/server/db.js';
import { found, membership_for } from '#lib/server/guards.js';
import { projects_dir } from '#lib/server/projects.js';
import { query } from '$app/server';
import {
	get_project as core_get_project,
	get_project_file as core_get_project_file,
	list_projects as core_list_projects,
} from '@werkerai/core';
import * as v from 'valibot';

const id = v.pipe(v.string(), v.uuid());

const version = v.optional(
	v.pipe(v.string(), v.regex(/^[0-9a-f]{40,64}$/)),
);

/** The active tenant's projects, the most recently saved first. */
export const get_projects = query(() => {
	const membership = membership_for('view:run');

	return core_list_projects(db, membership.tenant_id);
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
				membership.tenant_id,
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
			membership.tenant_id,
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
