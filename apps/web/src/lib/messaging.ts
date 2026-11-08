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
	dev_note:
		'Development view: the tenant comes from ?tenant= until sign-in exists.',
} as const;
