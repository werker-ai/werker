import * as v from 'valibot';
import {
	get_project,
	get_project_file,
	list_projects,
} from '../projects.ts';
import { define_operation, found } from './define.ts';
import { id_schema, text_schema } from './schemas.ts';

const version = v.optional(
	v.pipe(v.string(), v.regex(/^[0-9a-f]{40,64}$/)),
);

export const projects_list = define_operation({
	name: 'projects.list',
	kind: 'read',
	summary: 'The workspace’s projects, the most recently saved first.',
	permission: 'view:run',
	input: v.object({}),
	run: ({ db, workspace_id }) => list_projects(db, workspace_id),
});

export const projects_get = define_operation({
	name: 'projects.get',
	kind: 'read',
	summary:
		'A project, its versions and the files of one of them (the newest unless `version` names another).',
	permission: 'view:run',
	input: v.object({ project_id: id_schema, version }),
	run: async (
		{ db, projects_dir, workspace_id },
		{ project_id, version },
	) =>
		found(
			await get_project(
				db,
				projects_dir,
				workspace_id,
				project_id,
				version,
			),
		),
});

export const projects_file = define_operation({
	name: 'projects.file',
	kind: 'read',
	summary:
		'One file of a project as text; null when it is missing, too large or not text.',
	permission: 'view:run',
	input: v.object({
		project_id: id_schema,
		version,
		path: text_schema,
	}),
	run: async ({ db, projects_dir, workspace_id }, input) => {
		const content = await get_project_file(
			db,
			projects_dir,
			workspace_id,
			input,
		);

		// A zero byte means the file is not text.
		return {
			text:
				content && !content.includes(0) ? content.toString() : null,
		};
	},
});
