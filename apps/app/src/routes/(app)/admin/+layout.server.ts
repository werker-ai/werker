import { admin_sections } from '#lib/components/shell/nav-items.js';
import { error } from '@sveltejs/kit';
import type { LayoutServerLoad } from './$types';

/**
 * Admin is for those who configure the workspace or the instance; its
 * instance sections for instance admins only. Anyone else gets a 404,
 * so a refusal does not reveal the page exists.
 */
export const load: LayoutServerLoad = async ({ parent, route }) => {
	const { can_admin, instance_admin } = await parent();

	const section = admin_sections.find(
		(item) => route.id === `/(app)/admin/${item.slug}`,
	);

	if (!can_admin || (section?.instance && !instance_admin)) {
		error(404, 'Not found');
	}
};
