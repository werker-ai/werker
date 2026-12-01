import { installation } from '#lib/server/db.js';
import { redirect } from '@sveltejs/kit';

export async function load() {
	if (!(await installation().pending())) redirect(303, '/sign-in');
}
