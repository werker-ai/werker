import {
	email_password_context,
	seal_secret_for_master_key,
} from '@werkerai/connections';
import {
	remove_email_settings as db_remove_email_settings,
	save_email_settings as db_save_email_settings,
	queue_email,
	read_email_settings,
	read_email_status,
	type Db,
} from '@werkerai/db';
import {
	email_securities,
	type EmailSettings,
} from '@werkerai/domain';
import {
	email_text,
	is_email_address,
	type EmailWords,
} from '@werkerai/rules';

/** How long the web app waits for a worker to send the test email. */
const test_wait_ms = 30_000;

const status_poll_ms = 500;

const host_pattern = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i;

/** Characters that mean something in an address. */
const address_characters = /[\p{Cc}<>()[\],;:"\\]/u;

/** Characters that could end the sender's name early. */
const name_characters = /[\p{Cc}<>"\\]/u;

export function check_address(text: string) {
	const address = text.trim();

	if (!is_email_address(address) || address_characters.test(address))
		throw new TypeError('Enter a full email address.');

	return address;
}

/**
 * Checks email settings and returns them cleaned, or throws a
 * TypeError naming the first problem.
 */
export function check_email_settings(
	settings: EmailSettings,
): EmailSettings {
	const host = settings.host.trim().toLowerCase();
	const username = settings.username.trim();
	const from_name = settings.from_name.trim();

	if (!host_pattern.test(host))
		throw new TypeError(
			'The server must be a host name, such as smtp.example.com.',
		);

	if (
		!Number.isInteger(settings.port) ||
		settings.port < 1 ||
		settings.port > 65_535
	)
		throw new TypeError('The port must be from 1 to 65535.');

	if (!email_securities.includes(settings.security))
		throw new TypeError('Unknown encryption.');

	if (!username) throw new TypeError('A username is required.');

	if (name_characters.test(from_name))
		throw new TypeError(
			'The sender name cannot contain < > " or \\.',
		);

	return {
		host,
		port: settings.port,
		security: settings.security,
		username,
		from_name,
		from_address: check_address(settings.from_address),
	};
}

/** The instance's email settings; null while email is not set up. */
export function get_email_settings(db: Db) {
	return read_email_settings(db);
}

/**
 * Saves the email settings, with the password sealed so that only a
 * worker can open it. An empty password keeps the stored one. The
 * caller has checked that the user is an instance admin. Throws a
 * TypeError for a bad value.
 */
export async function save_email_settings(
	db: Db,
	settings: EmailSettings,
	password: string,
	seal_key: Buffer,
) {
	const typed = password.trim();

	const saved = await db_save_email_settings(
		db,
		check_email_settings(settings),
		typed
			? seal_secret_for_master_key(
					seal_key,
					typed,
					email_password_context(),
				)
			: null,
	);

	if (!saved)
		throw new TypeError(
			'Enter the password or API key for this server and username.',
		);
}

/** Turns email off and forgets the password. */
export function remove_email_settings(db: Db) {
	return db_remove_email_settings(db);
}

/**
 * Sends a test email through the queue, once, and waits for a worker
 * to send it. Throws a TypeError, safe to show, when it was not sent.
 */
export async function send_test_email(
	db: Db,
	to: string,
	words: EmailWords,
	options: { wait_ms?: number } = {},
) {
	const address = check_address(to);

	if (!(await read_email_settings(db)))
		throw new TypeError('Email is not set up.');

	const id = await queue_email(db, {
		to: address,
		subject: words.subject,
		body: email_text(words),
		max_attempts: 1,
	});

	const deadline = Date.now() + (options.wait_ms ?? test_wait_ms);

	while (Date.now() < deadline) {
		const email = await read_email_status(db, id);

		if (email?.status === 'sent') return;

		if (email?.status === 'failed')
			throw new TypeError(email.error ?? 'The email was not sent.');
		await new Promise((done) => setTimeout(done, status_poll_ms));
	}

	throw new TypeError(
		'No worker has sent it yet. Check that a worker is running: the email stays queued.',
	);
}
