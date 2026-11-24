import { auth, db } from '#lib/server/db.js';
import { with_session } from '#lib/server/session.js';
import { getRequestEvent } from '$app/server';
import {
	choose_membership,
	current_user,
	record_action,
	sign_in_tenant,
	type CookieToSet,
	type UserAction,
} from '@werkerai/core';
import type { AuditData } from '@werkerai/domain';

/**
 * Records what the signed-in user just did, in a tenant's audit log or
 * (with a null tenant) the instance's. Call it once the action has
 * succeeded; it never throws.
 */
export function audit(tenant_id: string | null, action: UserAction) {
	const user = getRequestEvent().locals.user;

	return record_action(
		db,
		tenant_id,
		{ user_id: user?.id ?? null, email: user?.email ?? null },
		action,
	);
}

/** A short form of an ID, for a label. */
export const short = (id: string) => id.slice(0, 8);

/** What an event of the whole instance is about. */
export const instance_entity = {
	type: 'instance',
	id: 'instance',
	label: 'Instance',
	role: 'primary',
} as const;

const run_messages = {
	'run.queued': 'Started run',
	'run.cancelled': 'Stopped run',
	'run.answered': 'Answered run',
	'run.archived': 'Archived run',
	'run.restored': 'Restored run',
} as const;

/**
 * Records that the signed-in user started, stopped, answered, archived
 * or restored a run.
 */
export function audit_run(
	tenant_id: string,
	run_id: string,
	action: keyof typeof run_messages,
	data: AuditData = {},
) {
	return audit(tenant_id, {
		action,
		message: `${run_messages[action]} ${short(run_id)}.`,
		entities: [
			{
				type: 'run',
				id: run_id,
				label: short(run_id),
				role: 'primary',
			},
		],
		data,
	});
}

/**
 * Records that the signed-in user ran a run again: a `run.queued`
 * event about the new run that also names the run it repeats and how
 * that one stood (`data.rerun_of`, `data.rerun_status`), so a rerun
 * after a failure can be counted against the run that failed.
 */
export function audit_rerun(
	tenant_id: string,
	run_id: string,
	of: { id: string; status: string; model_id: string },
) {
	return audit(tenant_id, {
		action: 'run.queued',
		message: `Started run ${short(run_id)} again from ${short(of.id)}.`,
		entities: [
			{
				type: 'run',
				id: run_id,
				label: short(run_id),
				role: 'primary',
			},
			{
				type: 'run',
				id: of.id,
				label: short(of.id),
				role: 'related',
			},
		],
		data: {
			model_id: of.model_id,
			from: 'rerun',
			rerun_of: of.id,
			rerun_status: of.status,
		},
	});
}

/**
 * Records a sign-in in the tenant that becomes active. A failed one is
 * a warning in the tenant the email would have signed in to; an email
 * no user has is not recorded, as there is no tenant to record it in.
 * Never the password. It never throws.
 */
export async function audit_sign_in(
	email: string,
	session_cookies: readonly CookieToSet[] | null,
) {
	try {
		if (!session_cookies) {
			const target = await sign_in_tenant(auth(), email);

			if (!target) return;

			await record_action(
				db,
				target.tenant_id,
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

		const membership =
			user &&
			choose_membership(user.memberships, user.active_tenant_id);

		if (!user || !membership) return;

		await record_action(
			db,
			membership.tenant_id,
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

/** Records that the signed-in user is signing out, in their active tenant. */
export async function audit_sign_out() {
	const user = getRequestEvent().locals.user;

	if (!user) return;

	const membership = choose_membership(
		user.memberships,
		user.active_tenant_id,
	);

	if (!membership) return;

	await audit(membership.tenant_id, {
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
