export const sign_in_copy = {
	title: 'Sign in',
	email: 'Email',
	password: 'Password',
	submit: 'Sign in',
	failed: 'That email and password do not match an account.',
	email_required: 'Enter your email.',
	email_invalid: 'Enter a valid email address.',
	password_required: 'Enter your password.',
	too_long: (maximum: number) =>
		`Use ${maximum} characters or fewer.`,
	submitting: 'Signing in…',
} as const;

export const setup_copy = {
	title: 'Set up Werker',
	description:
		'Create your administrator account. Provider keys are added in Connections after setup.',
	code: 'Setup code',
	code_help:
		'On your server, run: docker compose -f deploy/compose.yaml exec web node deploy/start.ts setup-code',
	code_required: 'Enter the setup code from your server.',
	password_length: 'Use 8 to 128 characters.',
	submit: 'Create administrator',
	submitting: 'Creating account…',
} as const;
