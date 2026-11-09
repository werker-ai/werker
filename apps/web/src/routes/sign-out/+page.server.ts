import { auth } from '#lib/server/db.js';
import { sign_out } from '@werkerai/core';
import { redirect } from '@sveltejs/kit';
import type { Actions } from './$types';

export const actions: Actions = {
	default: async ({ request, cookies }) => {
		for (const cookie of await sign_out(auth(), request.headers)) {
			cookies.set(cookie.name, cookie.value, cookie.options);
		}
		redirect(303, '/sign-in');
	},
};
