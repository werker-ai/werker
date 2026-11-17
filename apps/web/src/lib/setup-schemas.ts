import { setup_copy, sign_in_copy } from '#lib/messaging.js';
import * as v from 'valibot';

export const setup_schema = v.object({
	email: v.pipe(
		v.string(),
		v.trim(),
		v.nonEmpty(sign_in_copy.email_required),
		v.maxLength(254),
		v.rfcEmail(sign_in_copy.email_invalid),
	),
	_password: v.pipe(
		v.string(),
		v.trim(),
		v.minLength(8, setup_copy.password_length),
		v.maxLength(128, setup_copy.password_length),
	),
	_code: v.pipe(
		v.string(),
		v.trim(),
		v.nonEmpty(setup_copy.code_required),
		v.maxLength(128),
	),
});
