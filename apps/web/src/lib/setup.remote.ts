import { auth, installation } from '#lib/server/db.js';
import { setup_schema } from '#lib/setup-schemas.js';
import { form, getRequestEvent } from '$app/server';
import { invalid, redirect } from '@sveltejs/kit';
import { sign_in_email } from '@werkerai/core';

export const complete_setup = form(
	setup_schema,
	async ({ email, _password: password, _code: code }) => {
		try {
			await installation().complete({ email, password, code });
		} catch (failure) {
			if (failure instanceof TypeError) invalid(failure.message);
			throw failure;
		}

		const { request, cookies } = getRequestEvent();

		const session = await sign_in_email(auth(), request.headers, {
			email,
			password,
		});

		if (!session) redirect(303, '/sign-in');

		for (const cookie of session) {
			cookies.set(cookie.name, cookie.value, cookie.options);
		}

		redirect(303, '/admin');
	},
);
