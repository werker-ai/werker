export const email_copy = {
	tab: 'Email',
	title: 'Email connection',
	description:
		'The mail server Werker sends from, for the whole instance. Any provider with SMTP works. Verify your sending domain with the provider first.',
	status_on: 'Set up',
	status_off: 'Not set up',
	provider: 'Provider',
	other: 'Other SMTP server',
	host: 'Server',
	port: 'Port',
	security: 'Encryption',
	securities: {
		tls: 'TLS',
		starttls: 'STARTTLS',
	},
	username: 'Username',
	password: 'Password or API key',
	password_saved: 'A password is saved. Leave empty to keep it.',
	password_hint:
		'Stored sealed: the web app cannot read it back. A changed server or username needs it again.',
	from_name: 'Sender name',
	from_address: 'Sender address',
	from_hint: 'An address at a domain verified with the provider.',
	save: 'Save',
	saving: 'Saving…',
	saved: 'Email settings saved.',
	remove: 'Remove',
	removed: 'Email settings removed.',
	test_title: 'Send a test email',
	test_description:
		'Sent by a worker with the saved settings, as every email is.',
	test_to: 'To',
	test_send: 'Send test',
	test_sending: 'Sending…',
	test_sent: (to: string) =>
		`The mail server accepted the email to ${to}.`,
	test_email: {
		subject: 'Werker test email',
		heading: 'Email is set up',
		paragraphs: [
			'This is a test email from Werker. Every email is sent the same way.',
		],
	},
};
