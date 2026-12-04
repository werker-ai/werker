export const invite_copy = {
	invite: 'Invite by email',
	manual: 'Add with password',
	description: 'Send a link to join this workspace.',
	queued: 'Invitation email queued.',
	pending: 'Pending invitations',
	expired: 'Expired',
	resend: 'Resend',
	cancel: 'Cancel invitation',
	canceled: 'Invitation canceled.',
	refresh: 'Refresh status',
	delivery: {
		queued: 'Email queued',
		sending: 'Sending email',
		sent: 'Mail server accepted',
		failed: 'Email failed',
	},
	title: 'Workspace invitation',
	accept: 'Accept invitation',
	password: 'Choose a password',
	sign_in: 'Sign in to accept',
	wrong: 'Sign out and reopen this link to use the invited account.',
	unavailable:
		'This invitation is no longer available. Ask a workspace administrator for a new one.',
	summary: (email: string, workspace: string, role: string) =>
		`Invitation for ${email} to join ${workspace} as ${role}.`,
	mail: (workspace: string, url: string) => ({
		subject: 'Your Werker invitation',
		heading: 'Join a workspace',
		paragraphs: [
			`You have been invited to join ${workspace} on Werker.`,
		],
		action: { label: 'View invitation', url },
		footer:
			'If you did not expect this invitation, you can ignore it.',
	}),
};
