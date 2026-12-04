import type {
	ClaimedEmail,
	EmailSettings,
	EmailStatus,
} from '@werkerai/domain';
import type { Db, Queryable } from './client/client.ts';

/** Channel notified when an email is queued. */
export const email_queued_channel = 'email_queued';

const columns = `email_host AS host, email_port AS port, email_security AS security,
		        email_username AS username, email_from_name AS from_name,
		        email_from_address AS from_address`;

/** The instance's email settings; null while email is not set up. */
export async function read_email_settings(
	db: Db,
): Promise<EmailSettings | null> {
	const { rows } = await db.query<EmailSettings>(
		`SELECT ${columns}
		 FROM instance_settings WHERE email_host IS NOT NULL`,
	);

	return rows[0] ?? null;
}

/** The settings with the sealed password, which only a worker can open. */
export async function read_email_server(db: Db) {
	const { rows } = await db.query<
		EmailSettings & { password: string }
	>(
		`SELECT ${columns}, email_password AS password
		 FROM instance_settings WHERE email_host IS NOT NULL`,
	);

	return rows[0] ?? null;
}

/**
 * Saves the settings (the caller has checked the user is an instance
 * admin). A null password keeps the stored one. False when there is
 * none to keep for this server and username.
 */
export async function save_email_settings(
	db: Db,
	settings: EmailSettings,
	sealed_password: string | null,
) {
	const { rows } = await db.query<{ saved: boolean }>(
		'SELECT save_email_settings($1) AS saved',
		[{ ...settings, password: sealed_password }],
	);

	return rows[0]?.saved ?? false;
}

export async function remove_email_settings(db: Db) {
	await db.query('SELECT remove_email_settings()');
}

/** Queues an email for a worker to send, and returns its ID. */
export async function queue_email(
	db: Queryable,
	email: {
		to: string;
		subject: string;
		body: string;
		max_attempts: number;
	},
) {
	const { rows } = await db.query<{ id: string }>(
		'SELECT public.queue_email($1, $2, $3, $4) AS id',
		[email.to, email.subject, email.body, email.max_attempts],
	);

	if (!rows[0]) throw new Error('queue_email returned no ID');

	return rows[0].id;
}

/** Claims the next email due; null when there is none. */
export async function claim_next_email(
	db: Db,
	lease: string,
): Promise<ClaimedEmail | null> {
	const { rows } = await db.query<ClaimedEmail>(
		`SELECT email_id AS id, recipient AS to, email_subject AS subject,
		        email_body AS body, attempt, most_attempts AS max_attempts
		 FROM claim_next_email($1)`,
		[lease],
	);

	return rows[0] ?? null;
}

/**
 * Records how an attempt ended: sent with no error; tried again after
 * `retry_in` (such as `1 minute`); or failed with an error and no
 * retry.
 */
export async function finish_email(
	db: Db,
	email: Pick<ClaimedEmail, 'id' | 'attempt'>,
	error: string | null,
	retry_in: string | null,
) {
	await db.query('SELECT finish_email($1, $2, $3, $4)', [
		email.id,
		email.attempt,
		error,
		retry_in,
	]);
}

export async function read_email_status(db: Db, id: string) {
	const { rows } = await db.query<{
		status: EmailStatus;
		error: string | null;
	}>('SELECT status, error FROM email_status($1)', [id]);

	return rows[0] ?? null;
}
