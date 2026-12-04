import { admin_sections } from '#lib/components/shell/nav-items.js';
import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

/** Admin opens on its first section. */
export const load: PageServerLoad = () => {
	redirect(307, admin_sections[0].href);
};
