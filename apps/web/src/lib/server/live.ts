import { while_allowed } from '#lib/while-allowed.js';
import { dev } from '$app/env';
import type { RequestEvent } from '@sveltejs/kit';
import {
	choose_membership,
	current_user,
	has_permission,
} from '@werkerai/core';
import type { Membership, Permission } from '@werkerai/domain';
import { auth, db } from './db.ts';

/**
 * Keeps a live query's stream open only while the session that opened
 * it still holds `permission` in the same tenant. A stream outlives
 * the request's first check, so the session is read again at most once
 * a minute before a value is sent; signing out, losing the role or
 * switching tenant ends the stream.
 */
export function while_permitted<T>(
	event: Pick<RequestEvent, 'request'>,
	membership: Membership,
	permission: Permission,
	source: AsyncIterable<T>,
) {
	const headers = event.request.headers;
	// Dev sign-in gives a request without a session cookie its user, so
	// such a request's headers never resolve to one; it is not rechecked.
	let dev_passthrough = false;

	return while_allowed(source, async () => {
		if (dev_passthrough) return true;
		const user = await current_user(auth(), db, headers);

		if (!user) {
			dev_passthrough = dev;

			return dev;
		}

		const current = choose_membership(
			user.memberships,
			user.active_tenant_id,
		);

		return (
			current?.tenant_id === membership.tenant_id &&
			has_permission(current, permission)
		);
	});
}
