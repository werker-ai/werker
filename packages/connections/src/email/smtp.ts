import type { ClaimedEmail, EmailSettings } from '@werkerai/domain';
import { email_html } from '@werkerai/rules';
import nodemailer from 'nodemailer';
import * as v from 'valibot';
import { secret_context } from '../secrets/secrets.ts';

/**
 * What the instance's email password is sealed under: it belongs to
 * the install, not to a workspace.
 */
export const email_password_context = () =>
	secret_context('instance', 'email-password');

/** The instance's SMTP connection with its opened password. */
export type EmailServer = EmailSettings & { password: string };

const wait_ms = 15_000;

/** How the mail server is reached: always encrypted, and verified. */
export const smtp_options = (server: EmailServer) => ({
	host: server.host,
	port: server.port,
	secure: server.security === 'tls',
	requireTLS: server.security === 'starttls',
	auth: { user: server.username, pass: server.password },
	connectionTimeout: wait_ms,
	greetingTimeout: wait_ms,
	socketTimeout: wait_ms,
	// Only text is sent: nothing is read from disk or fetched.
	disableFileAccess: true,
	disableUrlAccess: true,
});

/**
 * The message. Its ID and the Resend key are the email's own, so a
 * retry after a lost answer can be recognised as the same email.
 */
export const smtp_message = (
	server: EmailSettings,
	email: ClaimedEmail,
) => ({
	from: { name: server.from_name, address: server.from_address },
	to: { name: '', address: email.to },
	subject: email.subject,
	text: email.body,
	html: email_html(email.body),
	messageId: `<${email.id}@${server.from_address.split('@').at(-1)}>`,
	headers: { 'Resend-Idempotency-Key': email.id },
});

export type EmailProblem = {
	/** Werker's own words, safe to store and show. */
	message: string;
	/** Whether trying again later could work. */
	retry: boolean;
};

/** The parts of nodemailer's errors that are read; the rest is not. */
const smtp_error = v.object({
	code: v.optional(v.string()),
	responseCode: v.optional(v.number()),
});

/** What went wrong, without the server's text or the password. */
export function email_problem(
	cause: unknown,
	server: EmailSettings,
): EmailProblem {
	const parsed = v.safeParse(smtp_error, cause);

	const { code, responseCode: response } = parsed.success
		? parsed.output
		: {};

	const permanent = response !== undefined && response >= 500;

	if (code === 'EAUTH')
		return {
			message: 'The mail server refused the username or password.',
			retry: false,
		};

	if (code === 'EENVELOPE')
		return {
			message: `The mail server refused the sender or recipient. Check that the domain of ${server.from_address} is verified with the provider.`,
			retry: !permanent,
		};

	if (response !== undefined)
		return {
			message: `The mail server refused the email (${response}).`,
			retry: !permanent,
		};

	return {
		message: `Could not reach ${server.host} on port ${server.port}. Check the server, port and encryption.`,
		retry: true,
	};
}

/** Sends one email; what went wrong, or null when it was accepted. */
export async function send_email(
	server: EmailServer,
	email: ClaimedEmail,
): Promise<EmailProblem | null> {
	const transport = nodemailer.createTransport(smtp_options(server));

	try {
		await transport.sendMail(smtp_message(server, email));

		return null;
	} catch (cause) {
		return email_problem(cause, server);
	} finally {
		transport.close();
	}
}
