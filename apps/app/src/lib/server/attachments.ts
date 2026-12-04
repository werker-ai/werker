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

/** Small bodies need no settings lookup. Unknown lengths are counted as read. */
export async function limit_body(
	request: Request,
	limit: () => Promise<number>,
	resolve: (request: Request) => Promise<Response>,
) {
	const refused = () =>
		new Response('The files are larger than this instance allows.', {
			status: 413,
		});

	if (!request.body) return resolve(request);
	const length = request.headers.get('content-length');

	if (length !== null) {
		return Number(length) > attachment_mb &&
			Number(length) > (await limit())
			? refused()
			: resolve(request);
	}

	let bytes = 0;
	let maximum: number | undefined;
	let exceeded = false;

	const counted = request.body.pipeThrough(
		new TransformStream<Uint8Array, Uint8Array>({
			async transform(chunk, controller) {
				bytes += chunk.byteLength;

				if (
					bytes > attachment_mb &&
					bytes > (maximum ??= await limit())
				) {
					exceeded = true;
					throw new Error('Request body too large');
				}

				controller.enqueue(chunk);
			},
		}),
		{ preventCancel: true },
	);

	const init = { body: counted, duplex: 'half' } as const;

	try {
		const response = await resolve(new Request(request, init));

		return exceeded ? refused() : response;
	} catch (error) {
		if (exceeded) return refused();
		throw error;
	}
}

export const handle_body_size: Handle = ({ event, resolve }) =>
	limit_body(
		event.request,
		async () =>
			attachment_request_bytes(await get_attachment_limits(db)),
		(request) =>
			resolve(
				request === event.request ? event : { ...event, request },
			),
	);
