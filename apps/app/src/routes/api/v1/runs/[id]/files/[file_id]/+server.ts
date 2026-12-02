import { api_failure, with_api_key } from '#lib/server/api/api.js';
import { download } from '#lib/server/api/download.js';
import { get_run_file, has_permission } from '@werkerai/core';
import type { RequestHandler } from './$types';

/** A file a run's step named, only ever as a download. */
export const GET: RequestHandler = ({ request, params }) =>
	with_api_key(
		request,
		async ({ db, projects_dir, caller: { membership } }) => {
			const file = has_permission(membership, 'view:run')
				? await get_run_file(
						db,
						projects_dir,
						membership.workspace_id,
						params.id,
						params.file_id,
					)
				: undefined;

			return file
				? download(file.name, file.content)
				: api_failure(404, 'not_found', 'Not found.');
		},
	);
