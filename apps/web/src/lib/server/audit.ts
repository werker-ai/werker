import { db } from '#lib/server/db.js';
import { getRequestEvent } from '$app/server';
import { record_action, type UserAction } from '@werkerai/core';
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

const run_messages = {
	'run.queued': 'Started run',
	'run.cancelled': 'Stopped run',
	'run.answered': 'Answered run',
} as const;

/** Records that the signed-in user started, stopped or answered a run. */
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
