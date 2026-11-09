import { sign_in_copy } from '#lib/messaging.js';
import * as v from 'valibot';

function required_text(message: string, maximum: number) {
	return v.pipe(
		v.string(message),
		v.trim(),
		v.nonEmpty(message),
		v.maxLength(maximum, sign_in_copy.too_long(maximum)),
	);
}

/**
 * Sign-in fields. The remote form validates with it on the server, and
 * the page runs it in the browser (preflight) so errors show per field
 * before a request is sent.
 */
export const sign_in_schema = v.object({
	email: v.pipe(
		required_text(sign_in_copy.email_required, 254),
		v.rfcEmail(sign_in_copy.email_invalid),
	),
	// The leading underscore keeps the password out of the values the
	// form repopulates.
	_password: required_text(sign_in_copy.password_required, 128),
	next: v.optional(v.string()),
});
