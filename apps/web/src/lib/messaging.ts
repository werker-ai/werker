export const product = {
	name: 'Werker',
	tagline: 'Describe the work.',
	description:
		'Werker is being built to turn your instructions into workflows that run.',
	status:
		'This is the project scaffold. Workflow generation and execution are not connected yet.',
} as const;

export const runs_copy = {
	title: 'Runs',
	empty: 'No runs yet. Queue one with the worker’s enqueue script.',
	workflow: 'Workflow',
	agent: 'Agent',
	attempts: 'Attempts',
	model: 'Model',
	events: 'Live events',
	no_events: 'Waiting for the worker…',
	result: 'Result',
	error: 'Error',
	back: 'All runs',
	signed_in_as: 'Signed in as',
	sign_out: 'Sign out',
} as const;

export const sign_in_copy = {
	title: 'Sign in',
	email: 'Email',
	password: 'Password',
	submit: 'Sign in',
	failed: 'That email and password do not match an account.',
} as const;
