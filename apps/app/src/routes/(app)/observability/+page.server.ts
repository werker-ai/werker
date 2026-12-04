import { observability_sections } from '#lib/components/shell/nav-items.js';
import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

/** Observability opens on its first section, at the range asked for. */
export const load: PageServerLoad = ({ url }) => {
	redirect(307, `${observability_sections[0].href}${url.search}`);
};
