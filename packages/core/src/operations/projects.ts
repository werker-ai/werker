import * as v from 'valibot';
import {
	delete_project,
	get_project,
	get_project_file,
	list_projects,
} from '../projects.ts';
import { define_operation, found, OperationError } from './define.ts';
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

export const projects_delete = define_operation({
	name: 'projects.delete',
	kind: 'write',
	summary:
		'Deletes a project and its files. Refused while a run works in it or a preview of it is running; the next run of what worked in it starts a new, empty project.',
	permission: 'delete:run',
	input: v.object({ project_id: id_schema }),
	run: async (context, { project_id }) => {
		const { db, workspace_id } = context;

		const name = found(
			await delete_project(db, workspace_id, project_id).catch(
				(cause: unknown) => {
					if (cause instanceof TypeError)
						throw new OperationError('conflict', cause.message);

					throw cause;
				},
			),
		);

		await context.audit({
			action: 'project.deleted',
			message: `Deleted project ${name}.`,
			entities: [
				{
					type: 'project',
					id: project_id,
					label: name,
					role: 'primary',
				},
			],
		});

		return { deleted: true };
	},
});
