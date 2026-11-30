import { interests } from '#lib/waiting-list.ts';
import { createHmac, timingSafeEqual } from 'node:crypto';
import * as v from 'valibot';

const link_schema = v.object({
	email: v.string(),
	interest: v.picklist(interests),
	until: v.number(),
});

export type Link = v.InferOutput<typeof link_schema>;

const signature = (secret: string, payload: string) =>
	createHmac('sha256', secret)
		.update(`werker waiting list:${payload}`)
		.digest();

/** A link's token: what was asked for, signed, so nothing is stored. */
export function sign_link(secret: string, link: Link) {
	const payload = Buffer.from(JSON.stringify(link)).toString(
		'base64url',
	);

	return `${payload}.${signature(secret, payload).toString('base64url')}`;
}

/** What a token was signed for; null when it is not ours or is old. */
export function read_link(secret: string, token: string) {
	const [payload = '', signed = ''] = token.split('.');
	const expected = signature(secret, payload);
	const given = Buffer.from(signed, 'base64url');

	if (
		given.length !== expected.length ||
		!timingSafeEqual(given, expected)
	)
		return null;

	// Signed by us, so it is the JSON we wrote.
	const link = v.parse(
		link_schema,
		JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')),
	);

	return link.until > Date.now() ? link : null;
}
