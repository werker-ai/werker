import { sign_in_schema } from '#lib/auth-schemas.js';
import { sign_in_copy } from '#lib/messaging.js';
import { safe_next } from '#lib/server/access.js';
import { audit_sign_in, audit_sign_out } from '#lib/server/audit.js';
import { auth } from '#lib/server/db.js';
import { form, getRequestEvent } from '$app/server';
import { error, invalid, redirect } from '@sveltejs/kit';
import {
	sign_out as core_sign_out,
	set_active_tenant,
	sign_in_email,
	type CookieToSet,
} from '@werkerai/core';
import * as v from 'valibot';

function set_cookies(cookies_to_set: readonly CookieToSet[]) {
	const { cookies } = getRequestEvent();

	for (const cookie of cookies_to_set) {
		cookies.set(cookie.name, cookie.value, cookie.options);
	}
}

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

/** Makes another of the user's tenants the active one. */
export const switch_tenant = form(
	v.object({ tenant_id: v.string() }),
	async ({ tenant_id }) => {
		const { request } = getRequestEvent();

		const session_cookies = await set_active_tenant(
			auth(),
			request.headers,
			tenant_id,
		);

		if (!session_cookies) error(404, 'Not found');
		set_cookies(session_cookies);
		redirect(303, '/dashboard');
	},
);
