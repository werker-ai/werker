import { safe_next } from '#lib/server/auth/access.js';
import { installation } from '#lib/server/db.js';
import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url }) => {
	if (await installation().pending()) redirect(303, '/setup');

	if (locals.user)
		redirect(303, safe_next(url.searchParams.get('next')));
};
