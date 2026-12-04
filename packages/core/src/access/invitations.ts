import {
	hash_new_password,
	is_role,
	type Auth,
} from '@werkerai/auth';
import {
	active_invitation,
	insert_invitation,
	invitation_recipient,
	invitation_transaction,
	join_by_invitation,
	pending_invitations,
	queue_email,
	read_email_settings,
	retire_invitation,
	type AuthPool,
	type Db,
} from '@werkerai/db';
import type { Membership } from '@werkerai/domain';
import { email_text, type EmailWords } from '@werkerai/rules';
import { createHash, randomBytes } from 'node:crypto';
import { check_address } from '../email.ts';
import {
	grantable_roles,
	has_permission,
	with_overrides,
} from './access.ts';

// The admin-visible UUID is a fingerprint, not the bearer token.
const fingerprint = (token: string) =>
	createHash('sha256').update(token).digest('hex').slice(0, 32);

const unavailable = () =>
	new TypeError('This invitation is no longer available.');

function may_invite(actor: Membership, role: string) {
	if (
		!has_permission(actor, 'configure:settings') ||
		!has_permission(actor, 'create:member') ||
		!is_role(role) ||
		!grantable_roles(actor).includes(role)
	)
		throw new TypeError('You cannot invite a member with this role.');
}

export async function invitation_admin(
	pool: AuthPool,
	db: Db,
	actor: Membership,
) {
	if (
		!has_permission(actor, 'configure:settings') ||
		!has_permission(actor, 'create:member')
	)
		return { email_enabled: false, pending: [] };

	return {
		email_enabled: !!(await read_email_settings(db)),
		pending: await pending_invitations(pool, actor.workspace_id),
	};
}

type Target = { email: string; role: string } | { id: string };

export async function issue_invitation(
	pool: AuthPool,
	db: Db,
	actor: Membership,
	inviter: string,
	target: Target,
	{
		origin,
		words,
	}: {
		origin: string | undefined;
		words: (workspace: string, url: string) => EmailWords;
	},
) {
	if (!(await read_email_settings(db)))
		throw new TypeError('Email is not set up.');

	if (!origin)
		throw new TypeError(
			'Set the app’s public ORIGIN before sending invitations.',
		);
	const token = randomBytes(32).toString('base64url');
	const url = new URL('/invitation', origin);
	url.searchParams.set('token', token);

	return invitation_transaction(pool, async (tx) => {
		const input =
			'id' in target
				? await retire_invitation(tx, actor.workspace_id, target.id)
				: target;

		may_invite(actor, input.role);
		const email = check_address(input.email).toLowerCase();

		if ((await invitation_recipient(tx, email))?.member)
			throw new TypeError(
				'This email already belongs to a workspace member.',
			);
		const message = words(actor.workspace_name, url.href);

		const mail_id = await queue_email(tx, {
			to: email,
			subject: message.subject,
			body: email_text(message),
			max_attempts: 3,
		});

		await insert_invitation(tx, {
			workspace: actor.workspace_id,
			inviter,
			id: fingerprint(token),
			email,
			role: input.role,
			mail_id,
		});

		return email;
	});
}

export async function cancel_invitation(
	pool: AuthPool,
	actor: Membership,
	id: string,
) {
	return invitation_transaction(pool, async (tx) => {
		const row = await retire_invitation(tx, actor.workspace_id, id);
		may_invite(actor, row.role);

		return row.email;
	});
}

export async function preview_invitation(
	pool: AuthPool,
	token: string,
) {
	const row = await active_invitation(pool, fingerprint(token));

	if (!row) return null;
	const recipient = await invitation_recipient(pool, row.email);

	if (recipient?.member) return null;

	return {
		workspace: row.workspace_name,
		email: row.email,
		role: row.role,
		existing: !!recipient,
	};
}

export async function accept_invitation(
	pool: AuthPool,
	db: Db,
	auth: Auth,
	token: string,
	user_id: string | null,
	password: string,
) {
	return invitation_transaction(pool, async (tx) => {
		const row = await active_invitation(tx, fingerprint(token), true);

		if (!row || !is_role(row.inviter_role)) throw unavailable();
		may_invite(
			await with_overrides(db, {
				workspace_id: row.workspace_id,
				workspace_name: row.workspace_name,
				role: row.inviter_role,
			}),
			row.role,
		);
		const existing = await invitation_recipient(tx, row.email);

		if (existing?.member) throw unavailable();

		if (
			(existing && existing.id !== user_id) ||
			(!existing && user_id)
		)
			throw new TypeError(
				'Use the invited account to accept this invitation.',
			);

		const credential = existing
			? { user_id: existing.id }
			: { hash: await hash_new_password(auth, password) };

		await join_by_invitation(tx, row, credential);

		return { email: row.email, workspace_id: row.workspace_id };
	});
}
