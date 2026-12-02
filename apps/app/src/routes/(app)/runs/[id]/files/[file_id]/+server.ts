import { require_permission } from '#lib/server/auth/access.js';
import { db } from '#lib/server/db.js';
import { projects_dir } from '#lib/server/projects.js';
import { error } from '@sveltejs/kit';
import { get_run_file } from '@werkerai/core';
import type { RequestHandler } from './$types';

/** Types a browser may show in place; everything else downloads. */
const inline_types = new Set([
	'text/plain',
	'text/csv',
	'text/tab-separated-values',
	'text/markdown',
	'application/json',
	'application/x-ndjson',
	'image/png',
	'image/jpeg',
	'image/gif',
	'image/webp',
	'image/svg+xml',
	'application/pdf',
]);

/**
 * A file a run's step named, read from the run's project. Files are
 * written by agents, so they
 * are served as untrusted: HTML is sent as plain text, the type is
 * never sniffed, and a sandboxing content security policy stops any
 * script in what is shown. `?download` always downloads.
 */
export const GET: RequestHandler = async (event) => {
	const { params, url } = event;

	const { workspace_id } = require_permission(event, 'view:run', {
		redirect_to_sign_in: false,
	});

	const file = await get_run_file(
		db,
		projects_dir,
		workspace_id,
		params.id,
		params.file_id,
	);

	if (!file) error(404, 'Not found');

	const type =
		file.media_type === 'text/html' ? 'text/plain' : file.media_type;

	const inline =
		!url.searchParams.has('download') && inline_types.has(type);

	const text = type.startsWith('text/') || type.endsWith('json');
	const name = encodeURIComponent(file.name);

	return new Response(new Uint8Array(file.content), {
		headers: {
			'content-type': text ? `${type}; charset=utf-8` : type,
			'content-length': String(file.content.length),
			'content-disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${name}`,
			'x-content-type-options': 'nosniff',
			'content-security-policy':
				"default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
			'cache-control': 'private, max-age=3600',
		},
	});
};
