import { api_failure, with_api_key } from '#lib/server/api/api.js';
import { download_zip } from '#lib/server/api/download.js';
import { get_project_zip, has_permission } from '@werkerai/core';
import type { RequestHandler } from './$types';

/** A project as a zip: its newest version, or the one `?version=` names. */
export const GET: RequestHandler = ({ request, params, url }) =>
	with_api_key(
		request,
		async ({ db, projects_dir, caller: { membership } }) => {
			const zip = has_permission(membership, 'view:run')
				? await get_project_zip(
						db,
						projects_dir,
						membership.workspace_id,
						params.id,
						url.searchParams.get('version') ?? undefined,
					).catch(() => null)
				: null;

			return zip
				? download_zip(zip)
				: api_failure(404, 'not_found', 'Not found.');
		},
	);
