import { require_permission } from '#lib/server/auth/access.js';
import { db } from '#lib/server/db.js';
import { error, type ServerLoadEvent } from '@sveltejs/kit';
import { get_run } from '@werkerai/core';

/** Both run pages route and render from the same workspace-scoped read. */
export async function load_run_page(
	event: ServerLoadEvent,
	id: string,
) {
	const { workspace_id } = require_permission(event, 'view:run');

	if (!/^[0-9a-f-]{36}$/i.test(id)) error(404, 'Not found');
	const run = await get_run(db, workspace_id, id);

	if (!run) error(404, 'Not found');
	event.depends(`/runs/${run.id}`);

	return { run, workspace_id };
}
