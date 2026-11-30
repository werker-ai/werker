import {
	email_password_context,
	open_secret,
	send_email,
	type EmailProblem,
} from '@werkerai/connections';
import {
	claim_next_email,
	email_queued_channel,
	finish_email,
	read_email_server,
	type Db,
} from '@werkerai/db';
import type { ClaimedEmail } from '@werkerai/domain';

/** Longer than sending can take, so a claim outlives its attempt. */
const lease = '5 minutes';

/** Picks up retries that are due, and any missed notification. */
const poll_ms = 30_000;

/** The wait before attempt 2, and before each one after it. */
const retry_waits = ['1 minute', '10 minutes'] as const;

const message_of = (cause: unknown) =>
	cause instanceof Error ? cause.message : String(cause);

async function attempt(
	db: Db,
	master_key: Buffer,
	email: ClaimedEmail,
	send: typeof send_email,
): Promise<EmailProblem | null> {
	const server = await read_email_server(db);

	if (!server)
		return { message: 'Email is not set up.', retry: false };

	let password: string;

	try {
		// Decrypted only for this email; never stored or logged.
		password = open_secret(
			master_key,
			server.password,
			email_password_context(),
		);
	} catch {
		return {
			message:
				'The stored email password could not be opened. Enter it again.',
			retry: false,
		};
	}

	return send({ ...server, password }, email);
}

/** How long to wait before trying again; null to give up. */
export function retry_wait(
	email: Pick<ClaimedEmail, 'attempt' | 'max_attempts'>,
	problem: EmailProblem,
) {
	if (!problem.retry || email.attempt >= email.max_attempts)
		return null;

	return email.attempt === 1 ? retry_waits[0] : retry_waits[1];
}

/** Sends every email that is due, one at a time. */
export async function send_due_emails(
	db: Db,
	master_key: Buffer,
	send = send_email,
) {
	for (;;) {
		const email = await claim_next_email(db, lease);

		if (!email) return;

		const problem = await attempt(db, master_key, email, send);

		await finish_email(
			db,
			email,
			problem?.message ?? null,
			problem && retry_wait(email, problem),
		);
		// Never the address or the words.
		console.log(
			`email ${email.id.slice(0, 8)}: ${problem ? problem.message : 'sent'}`,
		);
	}
}

/**
 * Sends queued emails: woken by the queue's notification, and by a
 * slow poll. Each email is claimed, so several workers never send the
 * same one at once. Returns how to stop.
 */
export async function start_emails(db: Db, master_key: Buffer) {
	let sending = false;
	let again = false;

	const drain = async () => {
		again = true;

		if (sending) return;
		sending = true;

		try {
			while (again) {
				again = false;
				await send_due_emails(db, master_key);
			}
		} catch (cause) {
			console.error(`sending email failed: ${message_of(cause)}`);
		} finally {
			sending = false;
		}
	};

	const unlisten = await db.listen(
		email_queued_channel,
		() => void drain(),
	);

	const poll = setInterval(() => void drain(), poll_ms);
	void drain();

	return () => {
		unlisten();
		clearInterval(poll);
	};
}
