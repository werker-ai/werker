import {
	require_instance_admin,
	require_permission,
} from '#lib/server/auth/access.js';
import { getRequestEvent } from '$app/server';
import { error, invalid } from '@sveltejs/kit';
import type { Permission } from '@werkerai/domain';

/**
 * The membership the current remote call acts through, if its role
 * holds the permission; a 404 otherwise. A remote function may not
 * redirect to sign-in, so it never does.
 */
export const membership_for = (permission: Permission) =>
	require_permission(getRequestEvent(), permission, {
		redirect_to_sign_in: false,
	});

/** The signed-in user of the current remote call, if an instance admin; a 404 otherwise. */
export const instance_admin = () =>
	require_instance_admin(getRequestEvent());

/** A use case's TypeError is the caller's mistake: a 400 with its message. */
export async function checked<T>(work: () => Promise<T>) {
	try {
		return await work();
	} catch (failure) {
		if (failure instanceof TypeError) error(400, failure.message);
		throw failure;
	}
}

/**
 * `checked` for a form: a use case's TypeError becomes a validation
 * issue with its message, so the form keeps what was entered.
 */
export async function checked_form<T>(work: () => Promise<T>) {
	try {
		return await work();
	} catch (failure) {
		if (failure instanceof TypeError) invalid(failure.message);
		throw failure;
	}
}

/** The value a lookup or change gave back; a 404 when it is null, false or empty. */
export function found<T>(value: T | null | undefined | false) {
	if (!value) error(404, 'Not found');

	return value;
}
