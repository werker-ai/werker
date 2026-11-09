import { safe_next } from '#lib/server/access.js';
import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, url }) => {
	if (locals.user)
		redirect(303, safe_next(url.searchParams.get('next')));
};
