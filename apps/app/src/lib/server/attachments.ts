import { db } from '#lib/server/db.js';
import type { Handle } from '@sveltejs/kit/hooks';
import { get_attachment_limits } from '@werkerai/core';
import {
	attachment_mb,
	attachment_request_bytes,
	type AttachmentInput,
} from '@werkerai/domain';

/** Files from a form, as `runs.start` takes them. */
export function attachment_inputs(
	files: readonly File[],
): Promise<AttachmentInput[]> {
	return Promise.all(
		files.map(async (file) => ({
			name: file.name,
			media_type: file.type,
			content: Buffer.from(await file.arrayBuffer()).toString(
				'base64',
			),
		})),
	);
}

/**
 * Refuses a request body larger than the instance's attachment limits
 * allow, from its Content-Length, before it is read. adapter-node's
 * BODY_SIZE_LIMIT (apps/app/start.ts) is the ceiling for a body
 * without one. Bodies up to 1 MB pass without reading the settings.
 */
export const handle_body_size: Handle = async ({
	event,
	resolve,
}) => {
	const length = Number(event.request.headers.get('content-length'));

	if (
		length > attachment_mb &&
		length > attachment_request_bytes(await get_attachment_limits(db))
	)
		return new Response(
			'The files are larger than this instance allows.',
			{
				status: 413,
			},
		);

	return resolve(event);
};
