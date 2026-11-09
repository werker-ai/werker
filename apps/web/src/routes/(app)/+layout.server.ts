import { redirect } from '@sveltejs/kit';
import { choose_membership, has_permission } from '@werkerai/core';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = ({ locals, url }) => {
	if (!locals.user) {
		redirect(
			303,
			`/sign-in?next=${encodeURIComponent(url.pathname + url.search)}`,
		);
	}
	const membership = choose_membership(
		locals.user.memberships,
		locals.user.active_tenant_id,
	);
	return {
		email: locals.user.email,
		memberships: locals.user.memberships,
		membership,
		can_admin: has_permission(membership, 'configure:settings'),
	};
};
