import { require_permission } from '#lib/server/auth/access.js';
import { db } from '#lib/server/db.js';
import { download_zip } from '#lib/server/api/download.js';
import { projects_dir } from '#lib/server/projects.js';
import { error } from '@sveltejs/kit';
import { get_project_zip } from '@werkerai/core';
import type { RequestHandler } from './$types';

/**
 * A project as a zip: its newest version, or the one `?version=`
 * names. It is what agents wrote, so it is only ever downloaded.
 */
export const GET: RequestHandler = async (event) => {
	const { workspace_id } = require_permission(event, 'view:run', {
		redirect_to_sign_in: false,
	});

	const zip = await get_project_zip(
		db,
		projects_dir,
		workspace_id,
		event.params.id,
		event.url.searchParams.get('version') ?? undefined,
	).catch(() => null);

	if (!zip) error(404, 'Not found');

	return download_zip(zip);
};
