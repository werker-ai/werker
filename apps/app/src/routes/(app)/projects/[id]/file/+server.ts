import { image_type } from '#lib/project/tree.js';
import { require_permission } from '#lib/server/auth/access.js';
import { db } from '#lib/server/db.js';
import { projects_dir } from '#lib/server/projects.js';
import { error } from '@sveltejs/kit';
import { get_project_file } from '@werkerai/core';
import type { RequestHandler } from './$types';

/** The largest file of a project the web app serves on its own. */
const max_bytes = 50 * 1024 * 1024;

/**
 * One file of a project (`?path=`), from its newest version or the
 * one `?version=` names. Agents wrote it, so it is served as
 * untrusted: only a picture is shown in place, the type is never
 * sniffed, and a sandboxing content security policy stops any script
 * in an SVG. Anything else, and `?download`, downloads.
 */
export const GET: RequestHandler = async (event) => {
	const { params, url } = event;

	const { workspace_id } = require_permission(event, 'view:run', {
		redirect_to_sign_in: false,
	});

	const path = url.searchParams.get('path') ?? '';

	const content = path
		? await get_project_file(db, projects_dir, workspace_id, {
				project_id: params.id,
				path,
				version: url.searchParams.get('version') ?? undefined,
				max_bytes,
			}).catch(() => null)
		: null;

	if (!content) error(404, 'Not found');

	const picture = image_type(path);
	const inline = !!picture && !url.searchParams.has('download');
	const name = encodeURIComponent(path.split('/').at(-1) ?? 'file');

	return new Response(new Uint8Array(content), {
		headers: {
			'content-type': picture ?? 'application/octet-stream',
			'content-length': String(content.length),
			'content-disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${name}`,
			'x-content-type-options': 'nosniff',
			'content-security-policy':
				"default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
			'cache-control': 'private, max-age=3600',
		},
	});
};
