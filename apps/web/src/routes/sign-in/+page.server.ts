import { auth } from '#lib/server/db.js';
import { safe_next } from '#lib/server/access.js';
import { sign_in_email } from '@werkerai/core';
import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, url }) => {
	if (locals.user)
		redirect(303, safe_next(url.searchParams.get('next')));
};

export const actions: Actions = {
	default: async ({ request, cookies, url }) => {
		const form = await request.formData();
		const field = (name: string) => {
			const value = form.get(name);
			return typeof value === 'string' ? value : '';
		};
		const email = field('email');
		const session_cookies = await sign_in_email(
			auth(),
			request.headers,
			{
				email,
				password: field('password'),
			},
		);
		if (!session_cookies) return fail(400, { email, failed: true });
		for (const cookie of session_cookies) {
			cookies.set(cookie.name, cookie.value, cookie.options);
		}
		redirect(303, safe_next(url.searchParams.get('next')));
	},
};
