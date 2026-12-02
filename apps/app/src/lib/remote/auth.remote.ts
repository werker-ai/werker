import { sign_in_schema } from '#lib/remote/auth-schemas.js';
import { sign_in_copy } from '#lib/messaging.js';
import { safe_next } from '#lib/server/auth/access.js';
import { audit_sign_in, audit_sign_out } from '#lib/server/audit.js';
import { auth } from '#lib/server/db.js';
import { set_cookies } from '#lib/server/auth/session.js';
import { form, getRequestEvent } from '$app/server';
import { invalid, redirect } from '@sveltejs/kit';
import {
	sign_out as core_sign_out,
	sign_in_email,
} from '@werkerai/core';

/** Signs in with email and password, then goes to `next`. */
export const sign_in = form(
	sign_in_schema,
	async ({ email, _password, next }) => {
		const { request } = getRequestEvent();

		const session_cookies = await sign_in_email(
			auth(),
			request.headers,
			{
				email,
				password: _password,
			},
		);

		await audit_sign_in(email, session_cookies);

		// invalid() keeps the entered email, unlike a returned result.
		if (!session_cookies) invalid(sign_in_copy.failed);
		set_cookies(session_cookies);
		redirect(303, safe_next(next ?? null));
	},
);

export const sign_out = form(async () => {
	const { request } = getRequestEvent();
	// Recorded first: afterwards there is no session to record it for.
	await audit_sign_out();
	set_cookies(await core_sign_out(auth(), request.headers));
	redirect(303, '/sign-in');
});
