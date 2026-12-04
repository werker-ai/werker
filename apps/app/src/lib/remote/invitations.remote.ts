import { invite_copy } from '#lib/messaging/invitations.js';
import { audit } from '#lib/server/audit.js';
import { checked, membership_for } from '#lib/server/auth/guards.js';
import { connection, db } from '#lib/server/db.js';
import { ORIGIN } from '$app/env/private';
import { command, getRequestEvent, query } from '$app/server';
import {
	cancel_invitation,
	invitation_admin,
	issue_invitation,
} from '@werkerai/core';
import { email_address_length } from '@werkerai/rules';
import * as v from 'valibot';

const admin = () => membership_for('configure:settings');

export const get_invitations = query(() =>
	invitation_admin(connection().pool, db, admin()),
);

const id = v.pipe(
	v.string(),
	v.regex(/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/),
);

export const send_invitation = command(
	v.union([
		v.object({
			email: v.pipe(v.string(), v.maxLength(email_address_length)),
			role: v.string(),
		}),
		v.object({ id }),
	]),
	async (target) => {
		const actor = admin();
		const by = getRequestEvent().locals.user!.id;

		const email = await checked(() =>
			issue_invitation(connection().pool, db, actor, by, target, {
				origin: ORIGIN,
				words: invite_copy.mail,
			}),
		);

		await audit(actor.workspace_id, {
			action: 'member.invited',
			message: `Queued an invitation for ${email}.`,
			entities: [
				{ type: 'member', id: email, role: 'primary', label: email },
			],
		});
		await get_invitations().refresh();
	},
);

export const withdraw_invitation = command(id, async (id) => {
	const actor = admin();

	const email = await checked(() =>
		cancel_invitation(connection().pool, actor, id),
	);

	await audit(actor.workspace_id, {
		action: 'member.invitation_canceled',
		message: `Canceled an invitation for ${email}.`,
		entities: [
			{ type: 'member', id: email, role: 'primary', label: email },
		],
	});
	await get_invitations().refresh();
});
