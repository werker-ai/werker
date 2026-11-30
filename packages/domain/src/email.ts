/** How the connection to the mail server is encrypted. */
export const email_securities = ['tls', 'starttls'] as const;

export type EmailSecurity = (typeof email_securities)[number];

/** The instance's SMTP connection, without its password. */
export type EmailSettings = {
	host: string;
	port: number;
	security: EmailSecurity;
	username: string;
	/** Shown beside the address; may be empty. */
	from_name: string;
	from_address: string;
};

export type EmailStatus = 'queued' | 'sending' | 'sent' | 'failed';

/** A provider whose SMTP server is known: what its form starts with. */
export type EmailPreset = {
	readonly name: string;
	readonly host: string;
	readonly port: number;
	readonly security: EmailSecurity;
	/** Set when every account signs in with the same username. */
	readonly username: string;
};

export const email_preset_names = [
	'resend',
	'brevo',
	'mailgun',
	'mailgun-eu',
] as const;

export type EmailPresetName = (typeof email_preset_names)[number];

export const email_presets: Readonly<
	Record<EmailPresetName, EmailPreset>
> = {
	resend: {
		name: 'Resend',
		host: 'smtp.resend.com',
		port: 465,
		security: 'tls',
		username: 'resend',
	},
	brevo: {
		name: 'Brevo',
		host: 'smtp-relay.brevo.com',
		port: 465,
		security: 'tls',
		username: '',
	},
	mailgun: {
		name: 'Mailgun (US)',
		host: 'smtp.mailgun.org',
		port: 465,
		security: 'tls',
		username: '',
	},
	'mailgun-eu': {
		name: 'Mailgun (EU)',
		host: 'smtp.eu.mailgun.org',
		port: 465,
		security: 'tls',
		username: '',
	},
};

/** An email a worker has claimed to send. */
export type ClaimedEmail = {
	id: string;
	to: string;
	subject: string;
	body: string;
	attempt: number;
	max_attempts: number;
};
