import { auth, db } from '#lib/server/db.js';
import { with_session } from '#lib/server/auth/session.js';
import { getRequestEvent } from '$app/server';
import {
	current_user,
	record_action,
	run_action,
	sign_in_workspace,
	type CookieToSet,
	type RunAction,
	type UserAction,
} from '@werkerai/core';
import type { AuditData } from '@werkerai/domain';

/**
 * Records what the signed-in user just did, in a workspace's audit log or
 * (with a null workspace) the instance's. Call it once the action has
 * succeeded; it never throws.
 */
export function audit(
	workspace_id: string | null,
	action: UserAction,
) {
	const user = getRequestEvent().locals.user;

	return record_action(
		db,
		workspace_id,
		{ user_id: user?.id ?? null, email: user?.email ?? null },
		action,
	);
}

/** Records what the signed-in user did to a run. */
export const audit_run = (
	workspace_id: string,
	...done: [action: RunAction, run_id: string, data?: AuditData]
) => audit(workspace_id, run_action(...done));

/** What an event of the whole instance is about. */
export const instance_entity = {
	type: 'instance',
	id: 'instance',
	label: 'Instance',
	role: 'primary',
} as const;

/**
 * Records a sign-in in the user's workspace. A failed one is a warning
 * in the workspace the email would have signed in to; an email no user
 * has is not recorded, as there is no workspace to record it in. Never
 * the password. It never throws.
 */
export async function audit_sign_in(
	email: string,
	session_cookies: readonly CookieToSet[] | null,
) {
	try {
		if (!session_cookies) {
			const target = await sign_in_workspace(auth(), email);

			if (!target) return;

			await record_action(
				db,
				target.workspace_id,
				{ user_id: null, email },
				{
					action: 'session.sign_in_failed',
					level: 'warning',
					message: `A sign-in as ${email} failed.`,
					entities: [
						{
							type: 'member',
							id: target.user_id,
							label: email,
							role: 'primary',
						},
					],
				},
			);

			return;
		}

		const user = await current_user(
			auth(),
			db,
			with_session(
				getRequestEvent().request.headers,
				session_cookies,
			),
		);

		if (!user?.membership) return;

		await record_action(
			db,
			user.membership.workspace_id,
			{ user_id: user.id, email: user.email },
			{
				action: 'session.signed_in',
				message: `${user.email} signed in.`,
				entities: [
					{
						type: 'member',
						id: user.id,
						label: user.email,
						role: 'primary',
					},
				],
			},
		);
	} catch (cause) {
		console.error(
			`sign-in was not recorded: ${cause instanceof Error ? cause.message : String(cause)}`,
		);
	}
}

/** Records that the signed-in user is signing out, in their workspace. */
export async function audit_sign_out() {
	const user = getRequestEvent().locals.user;

	if (!user?.membership) return;

	await audit(user.membership.workspace_id, {
		action: 'session.signed_out',
		message: `${user.email} signed out.`,
		entities: [
			{
				type: 'member',
				id: user.id,
				label: user.email,
				role: 'primary',
			},
		],
	});
}
