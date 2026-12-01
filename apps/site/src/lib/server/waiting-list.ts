import { waiting_list_copy } from '#lib/messaging.ts';
import { absolute_url, site } from '#lib/site.ts';
import {
	link_days,
	link_hash,
	type ConfirmResult,
	type Interest,
	type JoinResult,
} from '#lib/waiting-list.ts';
import { dev } from '$app/env';
import {
	RESEND_API_KEY,
	RESEND_CONTACTS_KEY,
	RESEND_HOST_SEGMENT,
	RESEND_USE_SEGMENT,
} from '$app/env/private';
import { email_html, email_text } from '@werkerai/rules';
import { add_contact, send_email } from './resend.ts';
import { send_limit } from './send-limit.ts';
import { read_link, sign_link } from './signed-link.ts';

const link_ms = link_days * 24 * 60 * 60_000;

/** Null unless every part is set. */
const setup =
	RESEND_API_KEY &&
	RESEND_CONTACTS_KEY &&
	RESEND_USE_SEGMENT &&
	RESEND_HOST_SEGMENT
		? {
				send_key: RESEND_API_KEY,
				contacts_key: RESEND_CONTACTS_KEY,
				segments: {
					use: RESEND_USE_SEGMENT,
					host: RESEND_HOST_SEGMENT,
				},
			}
		: null;

const limit = send_limit();

function log(cause: unknown) {
	console.error(
		`waiting list: ${cause instanceof Error ? cause.message : 'failed'}`,
	);
}

/**
 * Emails a link that confirms someone's interest. The answer says
 * nothing about who is on the list.
 */
export async function join_waiting_list(
	typed: string,
	interest: Interest,
): Promise<JoinResult> {
	if (!setup) return 'closed';

	const email = typed.trim().toLowerCase();
	// Per answer too: someone may want both.
	const request = `${interest}:${email}`;
	const allowed = limit.ask(request);

	if (allowed === 'full') return 'closed';

	if (allowed === 'recent') return 'joined';

	const token = sign_link(setup.contacts_key, {
		email,
		interest,
		until: Date.now() + link_ms,
	});

	// In the fragment, which no server or log sees.
	const path = `/${link_hash(token)}`;
	const { action, ...words } = waiting_list_copy.email;

	const text = email_text({
		...words,
		action: {
			label: action,
			url: dev ? `http://localhost:5232${path}` : absolute_url(path),
		},
	});

	try {
		await send_email(setup.send_key, {
			from: site.email_from,
			to: email,
			subject: words.subject,
			text,
			html: email_html(text),
		});

		return 'joined';
	} catch (cause) {
		limit.forget(request);
		log(cause);

		return 'failed';
	}
}

/** Adds the address a link was sent to to its Resend segment. */
export async function confirm_waiting_list(
	token: string,
): Promise<ConfirmResult> {
	if (!setup) return 'closed';

	const link = read_link(setup.contacts_key, token);

	if (!link) return 'old_link';

	try {
		await add_contact(
			setup.contacts_key,
			link.email,
			setup.segments[link.interest],
		);

		return 'done';
	} catch (cause) {
		log(cause);

		return 'failed';
	}
}
