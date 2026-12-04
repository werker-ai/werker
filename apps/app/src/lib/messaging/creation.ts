export const error_copy = {
	not_found_title: 'Page not found',
	not_found:
		'This page does not exist, or you do not have access to it.',
	error_title: 'Something went wrong',
	error:
		'Werker could not show this page. Try again, or go back to the dashboard.',
	dashboard: 'Go to the dashboard',
	home: 'Go home',
	retry: 'Try again',
} as const;

/** The model picker on New and wherever a saved agent or workflow runs. */
export const model_picker_copy = {
	model: 'Model',
	search_models: 'Search models',
	no_models: 'No models. Add a connection first.',
	no_matching_models: 'No models match.',
} as const;

export const new_copy = {
	title: 'New',
	heading: 'Describe the work.',
	placeholder:
		'What should Werker do? It asks what it needs to, shows you a brief, then builds an agent, a workflow or a team and runs it.',
	submit: 'Start',
	tools: (count: number) =>
		`${count} ${count === 1 ? 'tool' : 'tools'}`,
	tools_description: 'Tools every run in this workspace can use.',
	ideas: 'Ideas',
	ideas_description: 'Start from one of these and change it.',
	disclaimer: 'Werker uses AI. Check its results.',
	dictate: 'Dictate',
	dictate_stop: 'Stop dictating',
	dictate_connecting: 'Connecting the microphone',
	dictate_finishing: 'Finishing dictation',
	dictate_listening: 'Listening',
	dictate_no_microphone:
		'The microphone could not be used. Allow it for this site and try again.',
	dictate_failed: 'Dictation could not start. Try again.',
	dictate_lost:
		'Dictation lost its connection. What was heard is kept.',
	dictate_limit: 'Dictation stopped after five minutes.',
	attach: 'Attach files',
	attached: 'Attached files',
	attach_remove: (name: string) => `Remove ${name}`,
	drop_title: 'Drop files to attach them',
	drop_hint: (count: number, file_mb: number) =>
		`Images, PDFs, spreadsheets or any other file. Up to ${count} files, ${file_mb} MB each.`,
	idea_list: [
		'Summarise yesterday’s support tickets and flag the urgent ones.',
		'Check a website for broken links and report each one with its page.',
		'Turn a meeting transcript into action items with owners and dates.',
		'Compare three npm packages by downloads, last release and open issues, as a table.',
		'Every Monday at 9, list the pull requests still waiting for a review.',
		'Read a CSV of sales, chart revenue per month and name the best month.',
	],
} as const;

/** The creation page (/new/[id]): a request becoming saved work. */
export const creation_copy = {
	title: 'Creating',
	heading: {
		queued: 'Getting started',
		working: 'Creating your work',
		asking: 'A few details needed',
		saved: 'Saved',
		failed: 'Can’t create this yet',
		stopped: 'Stopped',
	},
	request: 'You asked for',
	request_more: 'Show all',
	request_less: 'Show less',
	progress: 'Progress',
	waiting: 'Waiting for a worker',
	read: 'Read your request',
	working: 'Working out the plan',
	/** The model is reasoning; what it reasons is not shown. */
	thinking_for: (elapsed: string) => `Thinking… ${elapsed}`,
	looking: 'Looking at what is connected',
	/** One thing creation read; null is the list of connections. */
	looked: (connection: string | null) =>
		connection
			? `Looked at what ${connection} offers`
			: 'Looked at your connections',
	asked: 'Asked you for details',
	saved: (steps: number) =>
		`Saved, with ${steps} ${steps === 1 ? 'step' : 'steps'}. Starting its first run.`,
	team_created: (name: string) =>
		`Created the team ${name}. Opening it while its members are written.`,
	setup_heading: 'Not set up yet',
	setup_stopped: 'Stopped: something is not set up',
	setup_title: 'This needs something that is not set up',
	offers_title: 'Saved work may already do this',
	offers_description:
		'Run one of these as it is, or make something new from your request.',
	offer_kind: { workflow: 'Workflow', agent: 'Agent' },
	offer_run: 'Run this',
	offer_new: 'Make something new',
	setup_description:
		'Nothing is saved or run yet. Set it up here, then continue.',
	setup_continue: 'Check again and continue',
	connect: (service: string) => `Connect ${service}`,
	open_connections: 'Connect it in Admin',
	open_sandboxes: 'Set up the sandbox in Admin',
	or_sandbox: 'Or set up the sandbox in Admin',
	ask_admin: 'An admin needs to set this up.',
	questions_title: 'Before this can be created',
	questions_description:
		'Nothing is saved or run until these are filled in.',
	continue: 'Continue',
	continuing: 'Continuing…',
	failed_description:
		'Nothing was saved or run. Change the request and try again.',
	stopped_description: 'You stopped this. Nothing was saved or run.',
	edit: 'Edit the request',
} as const;
