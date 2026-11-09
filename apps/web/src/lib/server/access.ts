import { error, redirect, type RequestEvent } from '@sveltejs/kit';
import { choose_membership, has_permission } from '@werkerai/core';
import type { Permission } from '@werkerai/domain';

/**
 * The membership a request acts through (the session's active tenant,
 * or the user's first), if its role holds the permission. Signed-out
 * page requests go to sign-in; a missing permission is a 404, so a
 * refusal does not reveal that the thing exists.
 */
export function require_permission(
	{ locals, url }: Pick<RequestEvent, 'locals' | 'url'>,
	permission: Permission,
	options: { redirect_to_sign_in?: boolean } = {},
) {
	if (!locals.user) {
		if (options.redirect_to_sign_in ?? true) {
			redirect(
				303,
				`/sign-in?next=${encodeURIComponent(url.pathname + url.search)}`,
			);
		}
		error(404, 'Not found');
	}
	const membership = choose_membership(
		locals.user.memberships,
		locals.user.active_tenant_id,
	);
	if (!membership || !has_permission(membership, permission)) {
		error(404, 'Not found');
	}
	return membership;
}

/** A same-site path to return to after sign-in. */
export function safe_next(next: string | null) {
	return next?.startsWith('/') && !next.startsWith('//')
		? next
		: '/dashboard';
}
