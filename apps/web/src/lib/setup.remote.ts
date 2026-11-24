import { auth, installation } from '#lib/server/db.js';
import { checked_form } from '#lib/server/guards.js';
import { set_cookies } from '#lib/server/session.js';
import { setup_schema } from '#lib/setup-schemas.js';
import { form, getRequestEvent } from '$app/server';
import { redirect } from '@sveltejs/kit';
import { sign_in_email } from '@werkerai/core';

export const complete_setup = form(
	setup_schema,
	async ({ email, _password: password, _code: code }) => {
		await checked_form(() =>
			installation().complete({ email, password, code }),
		);

		const { request } = getRequestEvent();

		const session = await sign_in_email(auth(), request.headers, {
			email,
			password,
		});

		if (!session) redirect(303, '/sign-in');

		set_cookies(session);
		redirect(303, '/admin');
	},
);
