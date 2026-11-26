import { require_permission } from '#lib/server/access.js';
import { periodic_check, while_allowed } from '#lib/while-allowed.js';
import { dev } from '$app/env';
import { getRequestEvent } from '$app/server';
import type { RequestEvent } from '@sveltejs/kit';
import {
	choose_membership,
	current_user,
	has_permission,
} from '@werkerai/core';
import type { Membership, Permission } from '@werkerai/domain';
import { auth, db } from './db.ts';

/**
 * Whether the session that opened a stream still holds `permission`
 * in the same tenant, read from the session again on each call.
 */
function permission_check(
	event: Pick<RequestEvent, 'request'>,
	membership: Membership,
	permission: Permission,
) {
	const headers = event.request.headers;
	// Dev sign-in gives a request without a session cookie its user, so
	// such a request's headers never resolve to one; it is not rechecked.
	let dev_passthrough = false;

	return async () => {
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
	};
}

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
	return while_allowed(
		source,
		permission_check(event, membership, permission),
	);
}

/** Check each outgoing SSE chunk, including trace notifications. Terminating
 * the transform cancels the run follower and releases its subscriptions. */
export function permitted_chunks(
	event: Pick<RequestEvent, 'request'>,
	membership: Membership,
	permission: Permission,
) {
	const permitted = periodic_check(
		permission_check(event, membership, permission),
	);

	return new TransformStream<Uint8Array, Uint8Array>({
		async transform(chunk, controller) {
			if (await permitted()) controller.enqueue(chunk);
			else controller.terminate();
		},
	});
}

/**
 * A live query's feed for the current remote call: checks `permission`
 * (a 404 without it), opens the tenant's feed with the request's abort
 * signal, and passes its values on only while the session still holds
 * the permission. Gives the membership too, for what is sent with them.
 */
export function permitted_feed<T>(
	permission: Permission,
	follow: (
		tenant_id: string,
		options: { signal: AbortSignal },
	) => AsyncIterable<T>,
) {
	const event = getRequestEvent();

	const membership = require_permission(event, permission, {
		redirect_to_sign_in: false,
	});

	const feed = follow(membership.tenant_id, {
		signal: event.request.signal,
	});

	return {
		membership,
		values: while_permitted(event, membership, permission, feed),
	};
}
