import { require_permission } from '#lib/server/access.js';
import { db } from '#lib/server/db.js';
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

	const name = encodeURIComponent(
		`${zip.name.replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '') || 'project'}.zip`,
	);

	return new Response(new Uint8Array(zip.content), {
		headers: {
			'content-type': 'application/zip',
			'content-length': String(zip.content.length),
			'content-disposition': `attachment; filename*=UTF-8''${name}`,
			'x-content-type-options': 'nosniff',
			'cache-control': 'private, no-store',
		},
	});
};
