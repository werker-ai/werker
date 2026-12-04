import type { EmailStatus } from '@werkerai/domain';
import type { AuthPool, Queryable } from '../client/client.ts';

export async function invitation_transaction<T>(
	pool: AuthPool,
	work: (tx: Queryable) => Promise<T>,
) {
	const tx = await pool.connect();

	try {
		await tx.query('BEGIN');
		const result = await work(tx);
		await tx.query('COMMIT');

		return result;
	} catch (cause) {
		await tx.query('ROLLBACK');

		if (
			cause instanceof Error &&
			'code' in cause &&
			cause.code === '23505'
		)
			throw new TypeError(
				'There is already an invitation or account for this email.',
			);
		throw cause;
	} finally {
		tx.release();
	}
}

export async function pending_invitations(
	pool: AuthPool,
	workspace: string,
) {
	return (
		await pool.query<{
			id: string;
			email: string;
			role: string;
			expired: boolean;
			delivery: EmailStatus | null;
		}>(
			`SELECT i.id, i.email, i.role, i."expiresAt" <= now() AS expired, e.status AS delivery
		 FROM auth.invitation i LEFT JOIN LATERAL public.email_status(i.email_id) e ON true
		 WHERE i."organizationId" = $1 AND i.status = 'pending' ORDER BY i."createdAt" DESC`,
			[workspace],
		)
	).rows;
}

export async function retire_invitation(
	tx: Queryable,
	workspace: string,
	id: string,
) {
	const row = (
		await tx.query<{ email: string; role: string }>(
			`UPDATE auth.invitation SET status = 'canceled'
		 WHERE "organizationId" = $1 AND id = $2 AND status = 'pending' RETURNING email, role`,
			[workspace, id],
		)
	).rows[0];

	if (!row)
		throw new TypeError('This invitation is no longer pending.');

	return row;
}

export async function insert_invitation(
	tx: Queryable,
	input: {
		workspace: string;
		inviter: string;
		id: string;
		role: string;
		email: string;
		mail_id: string;
	},
) {
	await tx.query(
		`INSERT INTO auth.invitation (id,"organizationId","inviterId",role,email,status,"expiresAt",email_id)
		VALUES ($1,$2,$3,$4,$5,'pending',now() + interval '7 days',$6)`,
		[
			input.id,
			input.workspace,
			input.inviter,
			input.role,
			input.email,
			input.mail_id,
		],
	);
}

export async function invitation_recipient(
	tx: Queryable,
	email: string,
) {
	return (
		await tx.query<{ id: string; member: boolean }>(
			`SELECT u.id, EXISTS(SELECT 1 FROM auth.member m WHERE m."userId" = u.id) AS member
		 FROM auth."user" u WHERE lower(u.email) = $1`,
			[email],
		)
	).rows[0];
}

export async function active_invitation(
	tx: Queryable,
	id: string,
	lock = false,
) {
	return (
		await tx.query<{
			id: string;
			workspace_id: string;
			workspace_name: string;
			email: string;
			role: string;
			inviter_role: string;
		}>(
			`SELECT i.id, o.id AS workspace_id, o.name AS workspace_name, i.email, i.role, m.role AS inviter_role
		 FROM auth.invitation i JOIN auth.organization o ON o.id = i."organizationId"
		 JOIN auth.member m ON m."userId" = i."inviterId" AND m."organizationId" = o.id
		 WHERE i.id = $1 AND i.status = 'pending' AND i."expiresAt" > now()
		 ${lock ? 'FOR UPDATE OF i FOR SHARE OF m' : ''}`,
			[id],
		)
	).rows[0];
}

/** Account, credential, membership and token consumption commit together. */
export async function join_by_invitation(
	tx: Queryable,
	invite: {
		id: string;
		workspace_id: string;
		email: string;
		role: string;
	},
	recipient: { user_id: string } | { hash: string },
) {
	let user_id: string;

	if ('hash' in recipient) {
		const { rows } = await tx.query<{ id: string }>(
			`INSERT INTO auth."user" (name,email,"emailVerified",role) VALUES ($1,$1,true,'user') RETURNING id`,
			[invite.email],
		);

		user_id = rows[0].id;
		await tx.query(
			`INSERT INTO auth.account ("accountId","providerId","userId",password,"updatedAt") VALUES ($1::text,'credential',$1::uuid,$2,now())`,
			[user_id, recipient.hash],
		);
	} else {
		user_id = recipient.user_id;
	}

	await tx.query(
		`INSERT INTO auth.member ("organizationId","userId",role,"createdAt") VALUES ($1,$2,$3,now())`,
		[invite.workspace_id, user_id, invite.role],
	);
	await tx.query(
		"UPDATE auth.invitation SET status = 'accepted' WHERE id = $1",
		[invite.id],
	);
}
