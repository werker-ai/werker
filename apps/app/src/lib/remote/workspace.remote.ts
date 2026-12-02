import { audit } from '#lib/server/audit.js';
import { auth } from '#lib/server/db.js';
import { checked, membership_for } from '#lib/server/auth/guards.js';
import { command } from '$app/server';
import { rename_workspace as core_rename_workspace } from '@werkerai/core';
import * as v from 'valibot';

/** Changes the name of the viewer's workspace. */
export const rename_workspace = command(v.string(), async (name) => {
	const membership = membership_for('configure:settings');

	const saved = await checked(() =>
		core_rename_workspace(auth(), membership, name),
	);

	await audit(membership.workspace_id, {
		action: 'workspace.renamed',
		message: `Renamed the workspace to ${saved}.`,
		entities: [],
		data: { from: membership.workspace_name, to: saved },
	});
});
