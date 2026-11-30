import { defineEnvVars } from '@sveltejs/kit/env';

// The waiting list. While any is unset, the form says sign-ups are closed.
export const variables = defineEnvVars({
	RESEND_API_KEY: {
		schema: (input) => input || undefined,
		description: 'Resend key with sending access: sends the link.',
	},
	RESEND_CONTACTS_KEY: {
		schema: (input) => input || undefined,
		description:
			'Resend key with full access: adds people who confirm. Also signs the emailed link.',
	},
	RESEND_USE_SEGMENT: {
		schema: (input) => input?.trim() || undefined,
		description:
			'ID of the Resend segment for people who want to use Werker.',
	},
	RESEND_HOST_SEGMENT: {
		schema: (input) => input?.trim() || undefined,
		description:
			'ID of the Resend segment for people who want Werker hosted for them.',
	},
});
