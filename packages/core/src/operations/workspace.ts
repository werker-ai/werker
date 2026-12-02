import * as v from 'valibot';
import {
	list_run_models,
	list_workspace_tools,
} from '../connections/connections.ts';
import { mention_rights } from '../access/mention-rights.ts';
import { list_mentionable } from '../picks.ts';
import { define_operation } from './define.ts';

export const workspace_mentionable = define_operation({
	name: 'workspace.mentionable',
	kind: 'read',
	summary:
		'What a description can use: connected services, saved agents and workflows, projects and starters, each kind only when your role may.',
	permission: 'run:workflow',
	input: v.object({}),
	run: async ({ db, workspace_id, membership }) => {
		const rights = mention_rights(membership);
		const all = await list_mentionable(db, workspace_id);

		return {
			connections: rights.connections ? all.connections : [],
			agents: rights.agents ? all.agents : [],
			workflows: rights.workflows ? all.workflows : [],
			projects: rights.projects ? all.projects : [],
			starters: rights.starters ? all.starters : [],
		};
	},
});

export const workspace_models = define_operation({
	name: 'workspace.models',
	kind: 'read',
	summary:
		'The models a run can use, the oldest connection’s first. No default is marked.',
	permission: 'view:run',
	input: v.object({}),
	run: ({ db, workspace_id }) => list_run_models(db, workspace_id),
});

export const workspace_tools = define_operation({
	name: 'workspace.tools',
	kind: 'read',
	summary:
		'The tools the workspace’s setup gives a run, as `name@version`.',
	permission: 'view:run',
	input: v.object({}),
	run: async ({ db, workspace_id }) => {
		const { labels } = await list_workspace_tools(db, workspace_id);

		return labels.toSorted();
	},
});
