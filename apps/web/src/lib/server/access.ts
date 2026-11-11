import { error, redirect, type RequestEvent } from '@sveltejs/kit';
import { choose_membership, has_permission } from '@werkerai/core';
import type { Permission } from '@werkerai/domain';

/**
 * The membership a request acts through (the session's active tenant,
 * or the user's first), if its role holds the permission. Signed-out
 * page requests go to sign-in; a missing permission is a 404, so a
 * refusal does not reveal that the thing exists. Remote functions
 * pass `redirect_to_sign_in: false`.
 */
export function require_permission(
	event: Pick<RequestEvent, 'locals' | 'url'>,
	permission: Permission,
	options: { redirect_to_sign_in?: boolean } = {},
) {
	const { locals } = event;

	if (!locals.user) {
		// Read url only here: remote queries may not access it, and they
		// pass redirect_to_sign_in: false.
		if (options.redirect_to_sign_in ?? true) {
			const { pathname, search } = event.url;
			redirect(
				303,
				`/sign-in?next=${encodeURIComponent(pathname + search)}`,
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

/**
 * The signed-in user, if they are an instance admin (above every
 * tenant: they set what the whole instance shares). Anyone else gets a
 * 404, so a refusal does not reveal the settings exist.
 */
export function require_instance_admin(
	event: Pick<RequestEvent, 'locals'>,
) {
	const user = event.locals.user;

	if (!user?.instance_admin) error(404, 'Not found');

	return user;
}

/** A same-site path to return to after sign-in. */
export function safe_next(next: string | null) {
	return next?.startsWith('/') &&
		!next.startsWith('//') &&
		!/[\\\p{Cc}]/u.test(next)
		? next
		: '/new';
}
