import type {
	AbilityId,
	NeedState,
	PlanSchedule,
} from '@werkerai/domain';

export const product = {
	name: 'Werker',
	tagline: 'Describe the work.',
	description:
		'Werker turns your instructions into agents and workflows that run.',
	status:
		'Early and not hardened: describe some work and Werker builds and runs it.',
} as const;

/** The public page at `/`. Planned things are worded as planned. */
export const landing_copy = {
	url: 'https://werker.cloud',
	sign_in: 'Sign in',
	lead: 'Say what you want done. Werker builds the agents and the workflow for it, then runs them in a sandbox where they can run code and produce files.',
	example: {
		label: 'An example of a run',
		you: 'You describe',
		description:
			'Check a website for broken links and report each one with its page.',
		werker: 'Werker builds and runs',
		steps: [
			{ name: 'Crawl the site', agent: 'Crawler' },
			{ name: 'Check every link', agent: 'Link checker' },
			{ name: 'Write the report', agent: 'Reporter' },
		],
		result: 'broken-links.md',
		result_note: 'The file the run keeps',
		note: 'An illustration. The agents and steps Werker builds depend on what you describe.',
	},
	run: {
		title: 'How a run goes',
		steps: [
			{
				name: 'You describe the work',
				detail:
					'Plain words, in one box. There are no blocks to wire together.',
			},
			{
				name: 'Werker builds what it needs',
				detail:
					'One agent for a single job, or a workflow of several agents when the work has stages. Both are saved.',
			},
			{
				name: 'It runs in a sandbox',
				detail:
					'Each run gets its own container, where agents run commands and keep files. You watch every step live.',
			},
			{
				name: 'It asks when it needs you',
				detail:
					'A step that needs something only you can give pauses the run. Answer, and the run continues from that step.',
			},
			{
				name: 'You run it again',
				detail:
					'Edit the saved agent or workflow, run it again, or put it on a schedule.',
			},
		],
	},
	state: {
		title: 'Where it stands',
		lead: 'Werker is early. It works end to end on one machine and is not hardened for public deployment.',
		built_title: 'Works today',
		built: [
			'Agents and workflows built from a description',
			'Runs that resume after a crash without redoing finished steps',
			'A sandbox per run, with keys kept outside it',
			'Schedules: every hour, day or week',
			'Connections to model providers, GitHub, HTTP APIs and MCP servers',
			'Sign-in, tenants and roles',
		],
		missing_title: 'Not built yet',
		missing: [
			'Billing and credits',
			'The hosted cloud',
			'Hardening for a public deployment',
			'Most automated backend tests',
		],
	},
	offerings: {
		title: 'Three ways to run it',
		lead: 'Werker is planned as open source under the MIT licence, with self-hosting first.',
		list: [
			{
				name: 'Self-hosted',
				detail:
					'Free. You run it on your own server and bring your own AI provider keys. A private single-server install works today.',
				status: 'Being built first',
			},
			{
				name: 'Hosted white-label',
				detail:
					'Werker runs the instance; you bring your provider accounts, your branding and your domain. Flat fee.',
				status: 'Planned',
			},
			{
				name: 'Cloud',
				detail:
					'AI and sandboxes included, paid with prepaid credits. For people who do not want provider accounts.',
				status: 'Planned',
			},
		],
	},
	footer: 'Werker is Dutch for worker.',
} as const;

export const factories_copy = {
	title: 'Factories',
	expand_navigation: 'Expand factories',
	collapse_navigation: 'Collapse factories',
	navigation_loading: 'Loading factories…',
	navigation_failed: 'Factories could not be loaded.',
	description_text:
		'Teams of agents you work with in conversations. A lead takes your request and delegates to specialists.',
	empty: 'No factories yet.',
	empty_hint:
		'A factory is a lead and its specialists. Name one, say what it works on, and start a conversation.',
	table_label: 'Factories in this tenant',
	search_noun: 'factories',
	column_name: 'Name',
	column_about: 'Works on',
	column_team: 'Team',
	open: 'Open',
	create_description:
		'Name the team and say what it works on. Adjust its members later under Team.',
	brief: 'What this team works on',
	brief_placeholder:
		'What will this team work on? For example: research competitors and write a weekly briefing.',
	team_summary: (specialists: number) =>
		`Lead + ${specialists} ${specialists === 1 ? 'specialist' : 'specialists'}`,
	presets: 'Presets',
	presets_title: 'Factory presets',
	presets_description:
		'What a new lead and a new specialist start with. Changes apply to factories created afterwards; existing teams keep their own settings.',
	presets_hint: 'Members start from your presets.',
	edit_presets: 'Edit presets',
	preset_builtin: 'Built-in',
	preset_edited: 'Edited',
	save_preset: 'Save preset',
	reset_preset: 'Reset to built-in',
	preset_saved: 'Preset saved.',
	preset_reset: 'Preset reset to the built-in.',
	member_name: 'Name',
	instructions: 'Instructions',
	instructions_hint:
		'Standing instructions for this role, sent with every turn.',
	responsibilities_hint:
		'What this member owns in the team. The lead sees it when choosing who to delegate to.',
	lead_tools_hint:
		'A lead coordinates; it usually needs no tools of its own.',
	no_tools: 'No tools',
	name_required: 'Give the factory a name.',
	model_required: 'Choose a model.',
	new_factory: 'New factory',
	team: 'Team',
	threads: 'Threads',
	no_threads: 'No threads yet.',
	thread_subject: 'Thread subject',
	create_thread: 'Start thread',
	starting_thread: 'Starting…',
	name: 'Factory name',
	description: 'Description',
	lead: 'Lead',
	member: 'Specialist',
	template: 'Agent template',
	model: 'Model',
	responsibilities: 'Responsibilities',
	allowed_tools: 'Allowed tools',
	tools_notice:
		'Tools are available only when configured for this tenant. Unselected tools are blocked.',
	shell: 'Shell',
	classify: 'Classify',
	choose_template: 'Choose an agent template',
	lead_preset: 'Lead preset',
	member_preset: 'Specialist preset',
	edit: 'Edit',
	edit_member: 'Edit configuration',
	save_member: 'Save configuration',
	saving_member: 'Saving…',
	cancel_edit: 'Cancel',
	member_saved: 'Configuration saved.',
	choose_model: 'Choose a model',
	create: 'Create factory',
	creating: 'Creating…',
	required: 'Complete all required fields.',
	clone_notice:
		'Each member gets an independent agent from its preset or a copy of its selected agent.',
	add_member: 'Add specialist',
	remove_member: 'Remove specialist',
	member_number: (number: number) => `Specialist ${number}`,
} as const;

export const factory_detail_copy = {
	conversations: 'Conversations',
	no_conversations: 'No conversations yet',
	conversation_hint:
		'Describe the work to start a conversation with your lead.',
	read_only_hint: 'Conversations with this team will appear here.',
	start: 'Start conversation',
	starting: 'Starting…',
	message: 'What would you like the team to work on?',
	placeholder: 'Describe the work, ask a question, or share an idea…',
	team_description:
		'Inspect the team and adjust how its members work.',
	room_settings: 'Rooms',
	conversation_prompt: 'How this team talks',
	conversation_prompt_hint:
		'Given to every member with each turn, before its own instructions.',
	builtin: 'Built-in',
	edited: 'Edited',
	use_builtin_prompt: 'Use the built-in text',
	turn_limit: 'Turns per message',
	turn_limit_hint: (builtin: number) =>
		`How many turns one of your messages may set off, counting every member asked, every follow-up and every member reading along. Members cannot ask each other past it. Blank uses the built-in ${builtin}.`,
	turn_limit_invalid:
		'Give a conversation prompt, and a whole number above 0 for the turn limit or leave it blank.',
	listen: 'Everyone reads every message',
	listen_hint:
		'Members in a room who are not addressed are still given each message, and may speak up when it concerns them. Each read is a model call.',
	save_room_settings: 'Save',
	room_settings_saved: 'Saved.',
	archived: 'Archived',
	retry: 'Retry send',
	retry_hint:
		'Your conversation was created. Your message is kept here; retry sends it to the same conversation.',
	open: 'Open conversation',
	open_hint:
		'Your message was sent. Open the conversation to continue.',
} as const;

export const factory_threads_copy = {
	messages: 'Messages',
	you: 'You',
	agent: 'Agent',
	empty: 'No messages yet. Send a task to start the conversation.',
	to: 'To',
	message: 'Message',
	placeholder: 'Describe the work or ask a follow-up…',
	keyboard_hint:
		'Enter to send · Shift+Enter for a new line · @name or @all to address members',
	send: 'Send message',
	sending: 'Sending…',
	run: 'View run',
	artifact: 'View artifact',
	archived: 'This thread is archived.',
	archived_label: 'Archived',
	archive: 'Archive thread',
	archiving: 'Archiving…',
	archive_failed: 'Could not archive this thread. Please try again.',
	choose_recipient: 'Choose who to address',
	everyone: 'Everyone',
	clear_recipients: 'Clear',
	recipients_hint:
		'Members you address reply in the room. The others are not asked, but see the messages when they are.',
	in_room: 'In this room',
	turn_state: {
		working: 'is working…',
		reading: 'is reading…',
		needs_input: 'is waiting for your answer',
		failed: 'failed without replying',
		cancelled: 'was stopped',
		empty: 'finished without replying',
	},
	answer: 'Answer',
	opened_room: 'Opened room',
	opened_from: 'Opened from',
	mention_hint: '@name addresses a member; @all addresses everyone',
	message_required:
		'Address at least one member and enter a message.',
} as const;

export const runs_copy = {
	title: 'Runs',
	empty: 'No runs yet. Start one from New.',
	workflow: 'Workflow',
	agent: 'Agent',
	attempts: 'Attempts',
	model: 'Model',
	events: 'Live events',
	no_events: 'Waiting for the worker…',
	no_events_finished: 'This run recorded no events.',
	activity: 'Activity',
	live: 'Live',
	steps: 'Steps',
	steps_progress: (done: number, total: number) =>
		`${done} of ${total} steps done`,
	duration: 'Duration',
	started: 'Started',
	not_started: 'Not started',
	notice: {
		done: 'Run finished',
		failed: 'Run failed',
		needs_input: 'A run is waiting for you',
	},
	activity_label: 'Runs in progress and waiting for you',
	activity_waiting: 'Waiting for you',
	activity_working: 'In progress',
	activity_answer: 'Answer',
	activity_more: (count: number) => `and ${count} more`,
	active_count: (count: number) =>
		`${count} ${count === 1 ? 'run' : 'runs'} in progress`,
	waiting_count: (count: number) =>
		`${count} ${count === 1 ? 'run is' : 'runs are'} waiting for you`,
	generating: 'Choosing an agent or workflow…',
	details: 'Details',
	id: 'Run ID',
	queued: 'Queued',
	run_again: 'Run again',
	rerunning: 'Starting…',
	edit_agent: 'Edit agent',
	edit_workflow: 'Edit workflow',
	stop: 'Stop run',
	stopping: 'Stopping…',
	stop_description:
		'Stop this execution? Its results and saved agent or workflow will be kept.',
	inactive: 'This run is no longer active.',
	archive: 'Archive',
	archiving: 'Archiving…',
	archive_description:
		'Hide this run from lists of runs? Its results, trace and costs are kept, and its link still opens it.',
	archive_many: (count: number) =>
		`Hide ${count} finished ${count === 1 ? 'run' : 'runs'} from lists of runs? Their results, traces and costs are kept, and their links still open them.`,
	archived: 'Archived',
	restore: 'Restore',
	restoring: 'Restoring…',
	not_archivable: 'Only finished runs can be archived.',
	not_archived: 'This run is not archived.',
	planning: 'New request',
	saved_agent: 'Saved agent',
	edit_note: 'Edits apply to future runs, not this execution.',
	copy: 'Copy',
	copied: 'Copied',
	tool: (name: string) => `Tool: ${name}`,
	tool_result: 'Tool result',
	cut_short: 'Only the start of the call is recorded.',
	output_of: (name: string) => `Output of ${name}`,
	planned: (count: number) =>
		`Planned ${count} ${count === 1 ? 'step' : 'steps'}`,
	step_state: {
		pending: 'Waiting',
		running: 'Running',
		done: 'Done',
		failed: 'Failed',
		needs_input: 'Needs input',
		cancelled: 'Stopped',
	},
	search_noun: 'runs',
	table_label: 'Runs in this tenant',
	kind: 'Kind',
	instructions: 'Instructions',
	status: 'Status',
	open: 'Open',
	open_new_tab: 'Open in a new tab',
	copy_id: 'Copy run ID',
	result: 'Result',
	error: 'Error',
	saved_workflow: 'Saved workflow',
	status_label: {
		queued: 'queued',
		running: 'running',
		done: 'done',
		failed: 'failed',
		needs_input: 'waiting for you',
		cancelled: 'stopped',
	},
	stale_answer:
		'This question is no longer waiting for an answer. Refresh to see the latest question.',
	decisions: 'Decisions',
	decisions_empty: 'No decisions are waiting for you.',
	decisions_loading: 'Loading decisions…',
	open_run: 'Open run',
	open_thread: 'Open factory thread',
	setup_title: 'Not set up yet',
	setup_description:
		'This needs something that is not set up, so nothing was saved or run. Set it up, then continue.',
	setup_continue: 'Check again and continue',
	setup_answer: 'Set up. Check again.',
	needs_title: 'Waiting for you',
	needs_description:
		'A step needs something only you can give. Answer and the run continues from that step.',
	answer: 'Your answer',
	send_answer: 'Continue the run',
	sending_answer: 'Continuing…',
	step_results: 'Step results',
	step_result_status: {
		done: 'Done',
		failed: 'Failed',
		needs_input: 'Asked for input',
	},
	files: 'Files',
	no_summary: 'No summary.',
} as const;

export const sandboxes_copy = {
	tab: 'Sandboxes',
	description:
		'Every run gets its own sandbox: a container where its agents run commands and keep files. These settings apply to the whole instance, every tenant included.',
	instance_only: 'Instance admins only',
	host: 'Sandbox host',
	host_description:
		'A Docker host with gVisor where sandboxes run. Leave empty for no sandboxes: runs then have no shell and keep no files.',
	host_placeholder: 'ssh://user@host',
	where: 'Where sandboxes run',
	where_description:
		'Pick one provider. With none set up, runs have no shell and keep no files.',
	adapter: 'Sandboxes run on',
	providers: {
		'docker-gvisor': {
			name: 'Your Docker host',
			company: 'Docker',
			place: 'Your server',
			summary:
				'Containers under gVisor on a host you run. The only choice where sandboxes can use saved keys and Git.',
		},
		daytona: {
			name: 'Daytona',
			company: 'Daytona',
			place: 'Hosted',
			summary:
				'Sandboxes on Daytona’s cloud, charged to your Daytona account by the second.',
		},
		'docker-cloud': {
			name: 'Docker Cloud Sandboxes',
			company: 'Docker',
			place: 'Hosted',
			summary:
				'MicroVMs on Docker’s cloud, charged to your Docker account by the second.',
		},
	},
	hosted_on: (provider: string) => `Run sandboxes on ${provider}`,
	hosted_on_hint: (company: string) =>
		`Off: runs have no shell and keep no files. On: ${company} charges your ${company} account for the sandboxes.`,
	key_hint:
		'Stored encrypted. Only workers can read it; it is never shown again.',
	key_saved: 'A key is saved. Enter a new one to replace it.',
	key_missing: 'No key is saved yet: sandboxes cannot start.',
	key_save: 'Save key',
	key_remove: 'Remove key',
	key_after_provider:
		'Save the change of provider before adding its key. Changing the provider removes the key saved for the last one.',
	daytona_key: 'Daytona API key',
	docker_id: 'Docker ID',
	docker_id_placeholder: 'your-docker-id',
	docker_token: 'Personal access token',
	docker_token_hint:
		'Create the token in your Docker account settings with “Allow Cloud Sandboxes access” ticked.',
	status_off: 'Off',
	status_checking: 'Checking…',
	status_checking_hint: 'Workers check within 30 seconds.',
	status_ok: 'Connected',
	status_failed: 'Check failed',
	notes: {
		'docker-gvisor': [
			'CPUs are a ceiling, not a reservation: sandboxes are idle while the model thinks, so they share CPUs well.',
			'Memory is what limits how many sandboxes fit.',
		],
		daytona: [
			'CPUs and memory round up to whole CPUs and whole GB.',
			'The process limit is not applied.',
			'Sandboxes cannot use saved keys or Git.',
			'The first sandbox from a new image takes longer while Daytona pulls it.',
		],
		'docker-cloud': [
			'Docker sells these five sizes only.',
			'Docker stops a sandbox 24 hours after it starts. Its files stay, and it starts again on the next command.',
			'Sandboxes cannot use saved keys or Git.',
			'One command returns at most 3 MB each of output and errors.',
		],
	},
	size: 'Size',
	each_description_docker: 'The size every sandbox gets.',
	size_label: (name: string, cpus: number, memory_gb: number) =>
		`${name} · ${cpus} ${cpus === 1 ? 'CPU' : 'CPUs'} · ${memory_gb} GB`,
	docker_at_once:
		'A Docker account runs 10 sandboxes at once unless Docker has raised its limit.',
	network_descriptions: {
		'docker-gvisor':
			'Sandboxes never get keys: the gateway adds them on the way out.',
		daytona:
			'Daytona enforces the allowed sites itself. On Daytona’s lower account tiers its own network limits apply instead.',
		'docker-cloud':
			'Docker enforces the allowed sites itself, on top of the Docker account’s own network policy.',
	},
	docker_allowlist_title:
		'The Docker account must deny every other site',
	docker_allowlist:
		'A new Docker account allows sandboxes to reach every site, and an account rule beats a sandbox’s. Run this once for the account; until then, runs fail instead of reaching every site.',
	docker_allowlist_command: 'sbx --cloud policy init deny-all',
	host_size: (cpus: number, memory_gb: string) =>
		`${cpus} CPUs · ${memory_gb} GB memory`,
	checked: (when: string) => `checked ${when}`,
	each: 'Each sandbox',
	each_description:
		'Limits for one sandbox. Empty means no limit: one sandbox can use the whole host.',
	cpus: 'CPUs',
	memory: 'Memory (MB)',
	processes: 'Processes',
	image: 'Image',
	image_hint: 'The container image every sandbox starts from.',
	at_once: 'How many at once',
	at_once_description:
		'Caps that keep the host from being overloaded and one tenant from taking every slot.',
	max_sandboxes: 'Sandboxes at once',
	fits: (count: number) =>
		`About ${count} fit: the host's memory divided by memory per sandbox.`,
	fits_unknown:
		'Set memory per sandbox to see how many fit on the host.',
	runs_per_worker: 'Runs per worker',
	runs_per_worker_hint: 'Each worker process runs this many at once.',
	runs_per_tenant: 'Runs per tenant',
	runs_per_tenant_hint: 'Empty for no cap.',
	stop_waiting: 'Stop sandboxes of runs waiting for input',
	stop_waiting_hint:
		'Frees their CPU and memory. Files stay, and the sandbox starts again when the run continues. Off: waiting sandboxes keep running and count towards the limit.',
	network: 'Network',
	network_open: 'Open',
	network_open_hints: {
		'docker-gvisor': '',
		daytona:
			'Sandboxes reach every site. On Daytona’s lower account tiers its own network limits still apply.',
		'docker-cloud':
			'Sandboxes reach every site the Docker account’s network policy allows: all of them, unless you changed it.',
	},
	network_none: 'No network',
	network_gateway: 'Only the allowed sites',
	allowed: 'Allowed sites',
	allowed_hint:
		'One per line, such as api.github.com, or .example.com for every subdomain.',
	no_limit: 'No limit',
	save: 'Save',
	saving: 'Saving…',
	discard: 'Discard changes',
	unsaved: 'Unsaved changes',
} as const;

export const markdown_copy = {
	download: 'Download',
	loading: 'Loading…',
	load_failed: 'This file could not be loaded.',
	no_preview: 'No preview for this file. Download it to open it.',
	missing_file: (path: string) => `File not found: ${path}`,
	rows_cut: (shown: number) => `Showing the first ${shown} rows.`,
} as const;

export const workflows_copy = {
	title: 'Workflows',
	description:
		'Workflows Werker generated from your descriptions. Run one again with its agents as they are now.',
	empty:
		'No saved workflows yet. Describe the work in New and Werker saves the workflow it builds.',
	table_label: 'Saved workflows in this tenant',
	search_noun: 'workflows',
	name: 'Name',
	steps: 'Steps',
	runs: 'Runs',
	last_run: 'Last run',
	never: 'Never',
	created: 'Created',
	open: 'Open',
	run: 'Run',
	running: 'Queuing…',
	no_models: 'Add a connection to run workflows.',
	made_from: 'Made from',
	source_run: 'The run that generated it',
	step_agent: (name: string) => `Agent: ${name}`,
	recent_runs: 'Recent runs',
	no_runs: 'Not run yet.',
	untitled: 'Untitled workflow',
	builder: 'Builder',
	open_builder: 'Open builder',
	new_workflow: 'New workflow',
	no_steps: 'No steps yet. Add one on the canvas.',
	start: 'Run by hand',
	start_detail: 'Started from Werker',
	add_step: 'Add a step…',
	no_agent: 'No agent',
	step_number: (n: number) => `Step ${n}`,
	state: {
		pending: 'Waiting',
		running: 'Running',
		done: 'Done',
		failed: 'Failed',
		needs_input: 'Needs input',
		cancelled: 'Stopped',
	},
	workflow_name: 'Workflow name',
	workflow_description: 'What it does',
	save: 'Save',
	saving: 'Saving…',
	discard: 'Discard changes',
	unsaved: 'Unsaved changes',
	save_before_run: 'Save your changes before running.',
	step: 'Step',
	step_hint: 'Select a step on the canvas to edit it.',
	step_name: 'Name',
	step_agent_label: 'Agent',
	step_instructions: 'Task',
	step_instructions_description:
		'What this step should produce. It also gets the output of every earlier step.',
	move_earlier: 'Move earlier',
	move_later: 'Move later',
	remove_step: 'Remove step',
	choose_agent: 'Choose an agent',
	choose_agent_description:
		'The step is done by this agent, with its standing instructions.',
	search_agents: 'Search agents…',
	no_agents: 'No agents found.',
	my_agents: 'My agents',
	new_agent: 'New agent',
	new_agent_description:
		'An agent does one job. Describe its role; each step gives it a task.',
	agent_name: 'Name',
	agent_instructions: 'Role',
	create_agent: 'Create and add',
	creating_agent: 'Creating…',
	cancel: 'Cancel',
	open_agent: 'Open agent',
} as const;

export const agents_copy = {
	title: 'Agents',
	description:
		'Each agent does one job. Workflow steps use agents; one agent can serve several steps.',
	empty:
		'No saved agents yet. Describe the work and Werker builds what it needs.',
	table_label: 'Saved agents in this tenant',
	search_noun: 'agents',
	name: 'Name',
	instructions: 'Role',
	task: 'Task',
	task_description:
		'What this agent does when run on its own. Workflow steps supply their own tasks.',
	recent_runs: 'Recent runs',
	no_runs: 'This agent has not run on its own yet.',
	instructions_description:
		'Standing instructions for the role. Runs already queued keep the old version.',
	workflows: 'Workflows',
	used_by: 'Used by',
	unused: 'No saved workflow uses this agent.',
	updated: 'Updated',
	open: 'Open',
	save: 'Save',
	saving: 'Saving…',
	saved: 'Saved.',
} as const;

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

export const connection_copy = {
	search: 'Search connections',
	category: 'Category',
	status: 'Status',
	add: 'Add connection',
	pick_description: 'Choose a service to connect.',
	pick_placeholder: 'Search services…',
	pick_none: 'No service matches.',
	palette: 'Connect a service…',
	palette_heading: 'Connections',
	palette_keywords: ['connectors', 'connections', 'integrations'],
	categories: {
		models: 'Models',
		code: 'Code',
		messaging: 'Messaging',
		cloud: 'Cloud',
		business: 'Business',
		web: 'Web',
		docs: 'Docs',
		custom: 'Custom',
	},
	access: {
		models: 'Models',
		api: 'API',
		git: 'Git',
		mcp: 'MCP',
	},
	access_detail: {
		models: 'Agents and workflows can run on this provider’s models.',
		api: 'Agents can call this API. Requests stay within the saved endpoint.',
		git: 'Sandboxes can clone, fetch and push through Werker’s Git gateway. The token stays outside the sandbox.',
		mcp: 'Agents can discover and call this server’s tools.',
	},
	connected_heading: 'Connected',
	connect_service: (name: string) => `Connect ${name}`,
	manage_service: (name: string) => `Manage ${name}`,
	reconnect: 'Reconnect',
	in_use: (count: number) =>
		count === 1 ? 'Connected' : `${count} connected`,
	no_match: 'No connections match.',
	clear_filters: 'Clear search and filters',
	none_connected:
		'Nothing connected yet. Start with a model provider so runs have a model to use.',
	none_connected_viewer: 'Nothing connected yet.',
	all_repositories: 'All repositories the token can access',
	repository_count: (count: number) =>
		count === 1 ? '1 repository' : `${count} repositories`,
	no_key_needed: 'This server needs no credential.',
	key_url: 'Where to get one',
	secure_note:
		'Werker tests the connection before saving. The credential is encrypted and never shown again.',
	model_fallback: 'A model provider for agents and workflows.',
	edit: 'Edit / reconnect',
	edit_description:
		'Update this connection or replace its credentials. Leave the credential blank to keep the saved one. Changes are tested before saving.',
	provider_required: 'Choose a provider or service.',
	name: 'Name',
	name_hint: 'Optional. Defaults to the provider or service name.',
	key: 'API key or token',
	key_required: 'Enter an API key or token.',
	key_keep: 'Leave blank to keep the saved credential.',
	url: 'Endpoint URL',
	url_hint:
		'The API base URL, or the full Streamable HTTP endpoint for MCP. HTTP connections are tested with a GET request.',
	model_url_hint:
		'Optional. Leave blank to use the provider’s default endpoint.',
	url_visibility_hint:
		'URLs and test paths are visible connection details. Do not include passwords, tokens or secret webhook URLs. Put credentials in the API key or token field.',
	endpoint_credentials_hint:
		'If you change this URL and leave the credential blank, the saved credential will be sent to the new endpoint.',
	check_path: 'Test path',
	check_path_hint:
		'Optional GET path within this API base URL, for example /auth.test. Leave blank to test the base URL. This checks HTTP reachability; task action permissions may differ.',
	url_required: 'Enter an endpoint URL.',
	url_invalid:
		'Enter an HTTP or HTTPS URL without credentials in it.',
	auth: 'Authentication',
	auth_bearer: 'Bearer token',
	auth_header: 'API key header',
	auth_none: 'No authentication',
	header_name: 'Header name',
	header_required: 'Enter the API key header name.',
	repositories: 'GitHub repositories',
	repositories_hint:
		'Optional owner/repo names, separated by commas or new lines. Leave empty to allow all repositories the token can access. The token’s permissions still apply.',
	repositories_invalid:
		'Use owner/repo names, separated by commas or new lines.',
	save: 'Test and connect',
	update: 'Test and save changes',
	saving: 'Testing and saving…',
	saved: 'Connection tested and saved.',
	test: 'Test connection',
	testing: 'Testing…',
	connected: 'Connected',
	failed: 'Needs attention',
	unchecked: 'Not tested',
	checked: 'Last tested',
	test_details: 'Test details',
	disconnect: 'Disconnect',
	disconnecting: 'Disconnecting…',
	disconnect_title: (name: string) => `Disconnect ${name}?`,
	disconnect_description:
		'Future runs cannot use this connection. Saved credentials and tool bindings are removed. In-flight operations may finish, and sandbox Git access can take up to 30 seconds to expire. Model connections used by active runs cannot be disconnected.',
	disconnected: 'Connection disconnected.',
	operation_failed: 'The connection could not be changed. Try again.',
} as const;

export type ServiceText = {
	readonly name: string;
	readonly description: string;
	readonly key?: string;
	readonly key_hint?: string;
};

/**
 * Names and descriptions for the service catalogue, by entry ID
 * (`lib/connection-catalog.ts`). `key` names the credential as the
 * service does; `key_hint` says which one to use.
 */
export const service_copy = {
	openai: {
		name: 'OpenAI',
		description: 'GPT models for agents and workflows.',
		key: 'API key',
	},
	anthropic: {
		name: 'Anthropic',
		description: 'Claude models for agents and workflows.',
		key: 'API key',
	},
	google: {
		name: 'Google Gemini',
		description: 'Gemini models through the Gemini API.',
		key: 'API key',
	},
	openrouter: {
		name: 'OpenRouter',
		description: 'Models from many providers through one key.',
		key: 'API key',
	},
	mistral: {
		name: 'Mistral',
		description: 'Mistral and Codestral models.',
		key: 'API key',
	},
	groq: {
		name: 'Groq',
		description: 'Open models served by Groq.',
		key: 'API key',
	},
	xai: {
		name: 'xAI',
		description: 'Grok models.',
		key: 'API key',
	},
	fireworks: {
		name: 'Fireworks AI',
		description: 'Open models served by Fireworks.',
		key: 'API key',
	},
	typesafe: {
		name: 'TypeSafe',
		description: 'Classifier models for structured decisions.',
		key: 'API key',
		key_hint:
			'Testing TypeSafe makes a small classification request and may incur usage.',
	},
	github: {
		name: 'GitHub',
		description:
			'Read repositories, pull requests and checks, and work with Git from a sandbox.',
		key: 'Personal access token',
		key_hint:
			'Give the token the repository access this work needs. Werker grants nothing beyond it.',
	},
	'github-mcp': {
		name: 'GitHub MCP',
		description:
			'GitHub’s own MCP server: issues, pull requests, code search and Actions as tools.',
		key: 'Personal access token',
	},
	gitlab: {
		name: 'GitLab',
		description:
			'Call the GitLab.com API for projects, merge requests and pipelines.',
		key: 'Personal access token',
		key_hint:
			'For a self-managed GitLab, use HTTP API with your own endpoint.',
	},
	slack: {
		name: 'Slack',
		description:
			'Post messages and read channels through the Slack Web API.',
		key: 'Bot token',
		key_hint:
			'Starts with xoxb-. Create a Slack app, add the scopes this work needs and install it to your workspace.',
	},
	discord: {
		name: 'Discord',
		description: 'Send messages and read channels as a Discord bot.',
		key: 'Bot token',
		key_hint:
			'Enter the word Bot, a space, then the token from your application’s Bot page.',
	},
	linear: {
		name: 'Linear',
		description:
			'Find, create and update issues and projects through Linear’s MCP server.',
		key: 'API key',
	},
	stripe: {
		name: 'Stripe',
		description:
			'Work with customers, payments and invoices through Stripe’s MCP server.',
		key: 'Restricted API key',
		key_hint:
			'Use a restricted key limited to what agents should be able to do.',
	},
	cloudflare: {
		name: 'Cloudflare',
		description:
			'Manage Workers, DNS and other resources through the Cloudflare API.',
		key: 'API token',
	},
	vercel: {
		name: 'Vercel',
		description:
			'Read projects and deployments through the Vercel API.',
		key: 'Access token',
	},
	tavily: {
		name: 'Tavily',
		description: 'Search the web and read pages.',
		key: 'API key',
	},
	brave: {
		name: 'Brave Search',
		description: 'Search the web.',
		key: 'API key',
	},
	kagi: {
		name: 'Kagi',
		description: 'Search the web.',
		key: 'API key',
	},
	firecrawl: {
		name: 'Firecrawl',
		description: 'Read web pages as text, and search the web.',
		key: 'API key',
	},
	exa: {
		name: 'Exa',
		description: 'Search the web and read pages.',
		key: 'API key',
	},
	linkup: {
		name: 'Linkup',
		description: 'Search the web.',
		key: 'API key',
	},
	context7: {
		name: 'Context7',
		description: 'Current library documentation for coding agents.',
	},
	deepwiki: {
		name: 'DeepWiki',
		description: 'Ask questions about public GitHub repositories.',
	},
	svelte: {
		name: 'Svelte',
		description:
			'Svelte and SvelteKit documentation and code checks.',
	},
	'cloudflare-docs': {
		name: 'Cloudflare Docs',
		description: 'Search the Cloudflare documentation.',
	},
	http: {
		name: 'HTTP API',
		description: 'Any service with an HTTP API and a key or token.',
	},
	mcp: {
		name: 'Remote MCP server',
		description: 'Any MCP server reachable over Streamable HTTP.',
	},
} as const satisfies Record<string, ServiceText>;

export const app_copy = {
	live: 'Live',
	reconnecting: 'Reconnecting…',
	nav_workspace: 'Workspace',
	nav_account: 'Account',
	new: 'New',
	dashboard: 'Dashboard',
	runs: 'Runs',
	workflows: 'Workflows',
	agents: 'Agents',
	files: 'Files',
	settings: 'Settings',
	admin: 'Admin',
	search: 'Search…',
	search_placeholder: 'Type a command or search…',
	no_results: 'No results.',
	describe: 'Describe the work',
	navigate: 'Navigate',
	theme: 'Theme',
	light: 'Light',
	dark: 'Dark',
	system: 'System',
	account: 'Account',
	sign_out: 'Sign out',
	toggle_sidebar: 'Toggle sidebar',
	tenants: 'Tenants',
} as const;

export const dashboard_copy = {
	title: 'Dashboard',
	description: 'How work in this tenant is going.',
	week_runs: 'Runs, last 7 days',
	success_rate: 'Success rate',
	success_note: (done: number, ended: number) =>
		`${done} of ${ended} finished runs`,
	median: 'Median duration',
	median_note: 'Of runs that finished',
	failed_week: 'Failed, last 7 days',
	none: '—',
	in_progress: 'In progress',
	done: 'Done',
	failed: 'Failed',
	stopped: 'Stopped',
	waiting: 'Waiting for you',
	activity: 'Activity',
	activity_description: 'Runs queued per day, last 14 days.',
	chart_kind: 'Chart type',
	chart_area: 'Area chart',
	chart_bars: 'Bar chart',
	saved: 'Workflows and agents',
	saved_description: 'Most recently run first.',
	saved_empty:
		'Nothing saved yet. Describe some work in New and Werker saves the agent or workflow it makes.',
	run_count: (count: number) =>
		`${count} ${count === 1 ? 'run' : 'runs'}`,
	never_run: 'Not run yet',
	last_run: 'Last run',
	run_again: 'Run again',
	starting: 'Starting…',
	open: 'Open',
	view_runs: 'All runs',
	empty: 'No runs yet. Start one from New.',
} as const;

export const settings_copy = {
	title: 'Settings',
	description: 'Your account, how Werker looks, and your tenants.',
	profile: 'Profile',
	profile_description: 'The account you are signed in with.',
	email: 'Email',
	role_in: (tenant: string) => `Role in ${tenant}`,
	sign_out: 'Sign out',
	appearance: 'Appearance',
	appearance_description: 'Saved in this browser.',
	tenants: 'Tenants',
	tenants_description:
		'Tenants you belong to. Runs, connections and members belong to the active one.',
	active: 'Active',
	switch: 'Switch',
} as const;

export const files_copy = {
	title: 'Files',
	description:
		'Files that runs in this tenant kept, newest first (up to 200).',
	empty:
		'No files yet. A step keeps a file by listing it when it finishes.',
	table_label: 'Files kept by runs in this tenant',
	search_noun: 'files',
	name: 'Name',
	run: 'Run',
	step: 'Step',
	type: 'Type',
	size: 'Size',
	created: 'Kept',
	open: 'Open',
	download: 'Download',
	open_run: 'Open its run',
} as const;

export const schedule_copy = {
	title: 'Schedule',
	description:
		'Run this by itself every hour, day or week. Scheduled runs use the saved version as it is at that time.',
	every: 'Runs every',
	every_label: { hour: 'Hour', day: 'Day', week: 'Week' },
	weekday: 'On',
	weekdays: [
		'Sunday',
		'Monday',
		'Tuesday',
		'Wednesday',
		'Thursday',
		'Friday',
		'Saturday',
	],
	time: 'At',
	minute: 'Minutes past',
	model: 'Model',
	time_zone: (zone: string) => `Times are in ${zone}.`,
	enabled: 'Schedule is on',
	next: 'Next run',
	last: 'Last run',
	paused: 'Off',
	last_error: 'The last scheduled run could not start',
	save: 'Save schedule',
	saving: 'Saving…',
	remove: 'Remove schedule',
	removing: 'Removing…',
	choose_model: 'Choose a model this tenant can run.',
} as const;

const two_digits = (value: number) => String(value).padStart(2, '0');

const ability_labels = {
	code: 'Code',
	ask_user: 'Asking you',
	classify: 'A classifier',
	shell: 'A sandbox to run commands in',
	files: 'Files kept from the sandbox',
	web: 'Web access',
	provider_api: 'A model provider, from the sandbox',
	http_service: 'A connected service',
	mcp_service: 'A connected MCP server',
	github_git: 'A GitHub repository',
	team: 'A team',
	standing_input: 'Remembering an answer for later runs',
	memory: 'Keeping data between runs',
	file_input: 'A file you upload',
	delivery: 'Sending the result somewhere',
	web_search: 'Web search',
} satisfies Record<AbilityId, string>;

const part_labels = new Map<string, string>([
	...Object.entries(ability_labels),
	['event', 'Starting when something happens'],
	['other', 'Something else'],
]);

const sandbox_admin =
	'An instance admin sets this in Admin, under Sandboxes.';

/** What a generated plan asked of the platform, on the run it made. */
export const plan_copy = {
	title: 'Plan',
	schedule: (schedule: PlanSchedule) => {
		const time = `${two_digits(schedule.hour)}:${two_digits(schedule.minute)}`;

		if (schedule.every === 'hour')
			return `Runs every hour at ${two_digits(schedule.minute)} minutes past.`;

		if (schedule.every === 'day')
			return `Runs every day at ${time} (${schedule.time_zone}).`;

		return `Runs every ${schedule_copy.weekdays[schedule.weekday] ?? 'week'} at ${time} (${schedule.time_zone}).`;
	},
	schedule_on: 'The schedule is on.',
	schedule_off:
		'The schedule is saved but off, because something it needs is not ready.',
	schedule_link: 'Change it',
	needs: 'Needs',
	need: (need: NeedState) => {
		const label = ability_labels[need.ability];

		if (need.hosts.length)
			return `${label}: ${need.hosts.join(', ')}`;

		if (need.service) return `${label}: ${need.service}`;

		return label;
	},
	missing: {
		sandbox: () => `No sandbox is set up. ${sandbox_admin}`,
		network: () => `The sandbox has no network. ${sandbox_admin}`,
		hosts: () =>
			`The sandbox network does not allow all of these sites. ${sandbox_admin}`,
		keys: () =>
			`Hosted sandboxes (Daytona, Docker cloud) cannot use saved keys or Git. That needs your own Docker host. ${sandbox_admin}`,
		classifier: () =>
			'No classifier is connected. Connect OpenAI or TypeSafe in Admin, under Connections.',
		connection: (need: NeedState) =>
			need.service
				? `${need.service} is not connected. Connect it in Admin, under Connections.`
				: 'That connection is not saved here.',
	} satisfies Record<
		NonNullable<NeedState['missing']>,
		(need: NeedState) => string
	>,
	unsupported: 'Not supported yet',
	part: (part: string) => part_labels.get(part) ?? part,
} as const;

export const equipment_copy = {
	title: 'Equipment',
	description:
		'The procedure this agent worked out on a run. Its later runs are given it, so they do not work the job out again.',
	empty:
		'None yet. When a run of this agent works out a repeatable procedure, it is saved here.',
	from_run: 'Worked out on',
	source_run: 'this run',
	discard: 'Discard',
	discarding: 'Discarding…',
	discard_note:
		'Discarding makes the next run work the job out again. Editing the role or task also sets it aside.',
} as const;

export const audit_copy = {
	tab: 'Audit',
	description:
		'What people, Werker and agents did in this tenant, newest first. Nothing here can be changed or deleted.',
	groups: {
		connection: 'Connection',
		member: 'Member',
		role: 'Role',
		instance: 'Instance',
		run: 'Run',
		sandbox: 'Sandbox',
		shell: 'Shell command',
		service: 'Service call',
		mcp: 'MCP call',
		agent: 'Agent',
		workflow: 'Workflow',
		schedule: 'Schedule',
		factory: 'Factory',
		models: 'Allowed models',
		session: 'Sign-in',
	},
	when: 'When',
	who: 'Who',
	kind: 'Kind',
	what: 'What happened',
	run: 'Run',
	details: 'Details',
	sources: { user: 'A person', system: 'Werker', agent: 'An agent' },
	empty: 'Nothing recorded yet.',
	empty_filtered: 'Nothing recorded for this.',
	instance_title: 'Instance',
	instance_description:
		'Changes to what the whole instance shares. Only instance admins see these.',
	only: (label: string) => `Only events touching ${label}`,
	about: (label: string) => `Only events touching ${label}`,
	clear: 'Show everything',
	copy_details: 'Copy details',
	search_noun: 'events',
	table_label: 'Audit events in this tenant',
	instance_table_label: 'Audit events of the instance',
	run_title: 'Audit log',
	run_description:
		'Who started and stopped this run, its sandbox, the shell commands it ran and the services it called.',
	run_show: 'Show audit log',
	run_hide: 'Hide audit log',
	run_refresh: 'Refresh',
	run_table_label: 'Audit events of this run',
	run_empty: 'Nothing recorded for this run yet.',
} as const;

export const analytics_copy = {
	tab: 'Analytics',
	description:
		'How people used this site over the last 30 days: every page loaded in a browser, on the landing page and in the app. No IP address or cookie is kept; a visitor is counted once a day from a hash that changes daily. Bots and visitors who ask not to be tracked are left out.',
	empty:
		'No page views recorded yet. They are recorded as people load pages in a browser.',
	views: 'Page views, 30 days',
	visitors_per_day: 'Visitors a day',
	visitors_per_day_note: 'Average over 30 days',
	signed_in_share: 'Signed in',
	signed_in_note: 'Share of page views',
	referred_share: 'From other sites',
	referred_note: 'Share of page views',
	chart: 'Page views and visitors per day',
	chart_note:
		'Visitors are counted once a day. A move between pages inside the app is not a new page view.',
	chart_views: 'Page views',
	chart_visitors: 'Visitors',
	pages: 'Top pages',
	pages_label: 'Most viewed pages',
	page: 'Page',
	referrers: 'Top referrers',
	referrers_label: 'Sites visitors came from',
	referrer: 'Site',
	devices: 'Devices',
	devices_label: 'Page views by device',
	device: 'Device',
	device_names: {
		desktop: 'Desktop',
		mobile: 'Phone',
		tablet: 'Tablet',
		other: 'Other',
	},
	browsers: 'Browsers',
	browsers_label: 'Page views by browser',
	browser: 'Browser',
	countries: 'Countries',
	countries_label: 'Page views by country',
	country: 'Country',
	signed_in: 'Signed in or not',
	signed_in_label:
		'Page views by signed-in visitors and anonymous ones',
	visitor: 'Visitor',
	signed_in_names: { signed_in: 'Signed in', anonymous: 'Anonymous' },
	views_column: 'Views',
	visitors_column: 'Visitors',
	share: 'Share',
	noun: 'rows',
	none: 'None recorded in the last 30 days.',
	no_countries:
		'No country recorded. A country is kept only when a trusted proxy in front of the app sets one (WERKER_COUNTRY_HEADER).',
} as const;

export const usage_copy = {
	tab: 'Usage',
	description:
		"What runs in this tenant spent on models over the last 30 days. Cost is at the provider catalog's prices and is an estimate.",
	cost: 'Cost, 30 days',
	input: 'Input tokens',
	output: 'Output tokens',
	runs: 'Runs with usage',
	tokens_chart: 'Tokens per day',
	cost_chart: 'Cost per day',
	chart_note: 'A run counts on the day it was queued.',
	by_model: 'By model',
	model: 'Model',
	model_runs: 'Runs',
	cached: 'Cached input',
	top_runs: 'Runs that spent most',
	run: 'Run',
	queued: 'Queued',
	tokens: 'Tokens',
	empty:
		'No usage recorded yet. It is recorded as runs finish, stop or wait.',
	run_tokens: 'Tokens',
	run_tokens_value: (input: string, output: string) =>
		`${input} in, ${output} out`,
	run_cost: 'Cost',
} as const;

export const admin_copy = {
	title: 'Admin',
	description: (tenant: string) =>
		`Access and connections for ${tenant}.`,
	your_role: 'Your role',
	members: 'Members',
	members_noun: 'members',
	members_label: 'Members of this tenant',
	connections: 'Connections',
	connections_noun: 'connections',
	connections_label: 'Tenant connections',
	connections_description:
		'Model providers and services this tenant’s runs can use. Credentials are never shown.',
	tools: 'Tools',
	tools_description: 'Every run in this tenant can use these.',
	roles: 'Roles',
	roles_description:
		'What each role can do in this tenant. Switch a permission on or off for a role; a dashed outline marks a change.',
	roles_built_in: 'Built-in',
	roles_edited: 'Edited',
	roles_reset: 'Reset to built-in',
	roles_reset_label: (role: string) => `Reset ${role} to built-in`,
	roles_reset_done: (role: string) =>
		`${role} is back to its built-in permissions.`,
	roles_locked_fixed: 'Locked: keeps every permission',
	roles_locked_own: 'Locked: your own role',
	roles_not_held:
		'You do not hold this permission, so you cannot switch it.',
	fixed_rules: 'Fixed rules',
	fixed_rules_description:
		'Not settings. Shown so nobody goes looking for a switch.',
	fixed_rules_list: [
		'Owner keeps every permission.',
		'Nobody changes their own role’s permissions.',
		'You can switch only permissions you hold yourself.',
		'Nobody changes or removes themselves, or a member whose role is above their own.',
	],
	planned: 'Planned',
	planned_description: 'Not built yet. Nothing here works.',
	planned_list: [
		{
			name: 'Invite by email',
			detail:
				'Werker emails a sign-in link, so an admin no longer types a password.',
		},
		{
			name: 'Change your own password',
			detail: 'A member replaces the password an admin gave them.',
		},
		{
			name: 'Change log',
			detail:
				'Who added, re-roled or removed a member, and who changed a role.',
		},
	],
	member_locked_self: 'Locked: this is you',
	member_locked_above: 'Locked: above your role',
	stat_members: (roles: readonly string[]) => {
		const counts = new Map<string, number>();

		for (const role of roles)
			counts.set(role, (counts.get(role) ?? 0) + 1);

		return [...counts]
			.map(([role, count]) => `${count} ${role}`)
			.join(', ');
	},
	stat_models: (available: number) =>
		`allowed, of ${available} available`,
	stat_none: 'None yet',
	permission_label: (
		action: string,
		resource: string,
		role: string,
	) => `${role}: ${action} ${resource}`,
	add_member: 'Add member',
	add_member_description:
		'They can sign in with this email and password straight away. Werker sends no email, so pass the password on yourself.',
	password: 'Password',
	password_hint:
		'At least 8 characters. Ignored when this person already has a Werker account: they keep their own password.',
	adding: 'Adding…',
	add: 'Add',
	member_added: (email: string) => `Added ${email}.`,
	member_added_existing: (email: string) =>
		`Added ${email}. They already had an account, so their password is unchanged.`,
	change_role: 'Change role',
	role_changed: (email: string, role: string) =>
		`${email} is now ${role}.`,
	remove_member: 'Remove from tenant',
	remove_member_title: (email: string) => `Remove ${email}?`,
	remove_member_description:
		'They lose access to this tenant. Their account and what they made here stay.',
	remove: 'Remove',
	member_removed: (email: string) => `Removed ${email}.`,
	resource: 'Resource',
	you: 'You',
	email: 'Email',
	role: 'Role',
	joined: 'Joined',
	provider: 'Provider',
	base_url: 'Base URL',
	added: 'Added',
	copy_email: 'Copy email',
	copy_id: 'Copy connection ID',
	no_tools: 'No tools bound yet.',
	models: 'Models',
	models_noun: 'models',
	models_label: 'Chat models this tenant’s connections offer',
	models_description:
		'Chat models from this tenant’s connections. Werker asks each provider which models its key can use; runs can only pick models that are available and allowed.',
	model: 'Model',
	availability: 'Availability',
	allowed: 'Allowed',
	allow_model: (model: string) => `Allow ${model}`,
	available: 'Available',
	unavailable: 'Not available',
	unchecked: 'Not checked',
	all_allowed: 'Every available model is allowed.',
	some_allowed: (count: number) =>
		`Only the ${count} allowed ${count === 1 ? 'model' : 'models'} can be used.`,
	check_never: (provider: string) => `${provider}: not checked yet`,
	check_ok: (provider: string, when: string) =>
		`${provider}: checked ${when}`,
	check_failed: (provider: string, reason: string) =>
		`${provider}: check failed: ${reason}`,
	check_now: 'Check now',
	checking: 'Checking…',
	all_on: 'All on',
	all_off: 'All off',
	none_allowed: 'Switch on at least one model to save.',
	save: 'Save',
	saving: 'Saving…',
	cancel: 'Cancel',
	no_models: 'No chat models. Add a model connection first.',
} as const;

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
		'What should Werker do? It decides whether you need an agent or a workflow, builds it, and runs it.',
	submit: 'Start',
	tools: (count: number) =>
		`${count} ${count === 1 ? 'tool' : 'tools'}`,
	tools_description: 'Tools every run in this tenant can use.',
	ideas: 'Or start from one of these.',
	disclaimer: 'Werker uses AI. Check its results.',
	idea_list: [
		'Summarise yesterday’s support tickets and flag the urgent ones.',
		'Check a website for broken links and report each one with its page.',
		'Turn a meeting transcript into action items with owners and dates.',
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
	progress: 'Progress',
	waiting: 'Waiting for a worker',
	read: 'Read your request',
	working: 'Working out the plan',
	thinking: 'Thinking',
	looking: 'Looking at what is connected',
	/** One thing creation read; null is the list of connections. */
	looked: (connection: string | null) =>
		connection
			? `Looked at what ${connection} offers`
			: 'Looked at your connections',
	asked: 'Asked you for details',
	saved: (steps: number) =>
		`Saved, with ${steps} ${steps === 1 ? 'step' : 'steps'}. Starting its first run.`,
	setup_heading: 'Not set up yet',
	setup_stopped: 'Stopped: something is not set up',
	setup_title: 'This needs something that is not set up',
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

/** Shared by every data table (components/data-table). */
export const table_copy = {
	search: (noun: string) => `Search ${noun}`,
	count: (shown: number, total: number, noun: string) =>
		shown === total
			? `${total} ${noun}`
			: `${shown} of ${total} ${noun}`,
	clear: 'Clear',
	select_all: (noun: string) => `Select all shown ${noun}`,
	select: (row: string) => `Select ${row}`,
	actions: 'Actions',
	more_actions: 'More actions',
	no_match: (noun: string) => `No ${noun} match.`,
	chosen: 'chosen',
	show_all: 'Show all',
	not_stated: 'Not stated',
	selected: (count: number) => `${count} selected`,
	clear_selection: 'Clear selection',
	cancel: 'Cancel',
	rows_per_page: 'Rows per page',
	rows_shown: (
		first: number,
		last: number,
		total: number,
		noun: string,
	) => `${first}–${last} of ${total} ${noun}`,
	first_page: 'First page',
	previous_page: 'Previous page',
	next_page: 'Next page',
	last_page: 'Last page',
} as const;

/**
 * Run traces and the Observability area. The wording of the ported
 * views follows my-pi's pi-observability, with "session" as "run".
 */
export const observability_copy = {
	title: 'Observability',
	description:
		'What this tenant’s runs did, turn by turn and tool call by tool call, how long each part took, what failed and what it cost.',
	nav: 'Observability',
	tab_overview: 'Overview',
	tab_runs: 'Runs',
	tab_tools: 'Tools',
	tab_costs: 'Costs',
	range: 'Time range',
	ranges: {
		'24h': 'Last 24 hours',
		'7d': 'Last 7 days',
		'30d': 'Last 30 days',
		'90d': 'Last 90 days',
	},
	just_now: 'just now',
	minutes_ago: (count: number) => `${count}m ago`,
	hours_ago: (count: number) => `${count}h ago`,
	days_ago: (count: number) => `${count}d ago`,

	// Overview
	no_activity: (range: string) => `No activity in ${range}`,
	no_activity_hint:
		'Start a run, or choose a longer time range. Turns are recorded when a step ends and when a run stops.',
	totals: 'Totals',
	cost: 'Cost',
	runs_count: (count: number) => `${count} runs`,
	turns: 'Turns',
	per_run: (value: string) => `${value} per run`,
	tool_calls: 'Tool calls',
	per_turn: (value: string) => `${value} per turn`,
	tool_errors: 'Tool errors',
	failed_calls: (count: string) => `${count} failed calls`,
	tokens: 'Tokens',
	cache_share: (share: string) => `${share} of input from cache`,
	latency_p50: 'Model latency p50',
	no_timed: 'No timed responses yet',
	p95: (value: string) => `p95 ${value}`,
	cost_per_day: 'Cost per day',
	cost_per_day_note:
		'Model spend, from the provider catalog’s prices',
	turns_per_day: 'Turns per day',
	turns_per_day_note:
		'One turn is one model response and its tool calls',
	slowest_tools: 'Slowest tools',
	p95_duration: '95th percentile duration',
	p95_duration_top: '95th percentile duration, top 12',
	all_tools: 'All tools',
	recent_runs: 'Recent runs',
	recent_runs_note: (range: string) =>
		`Most recently active in ${range}`,
	all_runs: 'All runs',
	p95_series: 'p95 duration',

	// Runs
	search_runs: 'Search by name, id or model',
	search_runs_label: 'Search runs',
	all_groups: 'All workflows and agents',
	group: 'Workflow or agent',
	runs_summary: (count: number, cost: string) =>
		`${count} runs · ${cost}`,
	run: 'Run',
	model: 'Model',
	last_active: 'Last active',
	no_runs: 'No runs in this range.',

	// Tools
	tools_used: 'Tools used',
	calls: 'Calls',
	errors: 'Errors',
	most_errors: (name: string, count: number) =>
		`Most from ${name} (${count})`,
	no_failed_calls: 'No failed calls',
	time_in_tools: 'Time in tools',
	recent_failures: 'Recent failures',
	recent_failures_note:
		'Newest first. Open one to see its full output in the run’s trace.',
	sorted_by_time: 'Sorted by total time spent',
	tool: 'Tool',
	p50: 'p50',
	p95_head: 'p95',
	max: 'Max',
	total_time: 'Total time',
	no_tool_calls_range: 'No tool calls in this range.',
	no_failures_range: 'No failures in this range.',
	no_error_output: 'No error output recorded.',
	model_call: 'model call',
	exit: (code: number) => `exit ${code}`,

	// Costs (Werker)
	costs_description:
		'What work cost over the range: model calls, sandbox time and service calls. Sandbox time and calls are priced from the instance’s price list; without a price they are shown as time or calls only.',
	by_agent: 'By agent',
	by_workflow: 'By workflow',
	by_factory: 'By factory',
	by_agent_note:
		'Model spend is split by the agent each step ran as. Sandbox time and service calls count only for a run that had one agent.',
	name: 'Name',
	runs_head: 'Runs',
	model_cost: 'Model',
	sandbox: 'Sandbox',
	services: 'Services',
	total: 'Total',
	no_rollups: 'Nothing in this range.',
	seconds: (value: string) => `${value} s`,
	calls_count: (count: number) => `${count} calls`,
	no_price: 'no price set',
	incomplete:
		'Not every part has a price: the total leaves those parts out.',

	// Run page
	tab_activity: 'Activity',
	tab_trace: 'Trace',
	trace_pending:
		'No turns recorded yet. They are written when a step ends and when the run stops.',
	run_totals: 'Run totals',
	tokens_with_cache: (value: string) => `${value} including cache`,
	elapsed: (value: string) => `${value} elapsed`,
	failed_count: (count: number) => `${count} failed`,
	none_failed: 'None failed',
	model_time: 'Model time',
	tool_time: 'Tool time',
	of_turn_time: (share: string) => `${share} of turn time`,
	turn_time_title: 'Where each turn’s time went',
	turn_time_note:
		'Model response, tool execution, and unattributed elapsed time.',
	series_model: 'Model',
	series_tools: 'Tools',
	series_other: 'Unattributed',
	turn_tooltip: (turn: string, interrupted: boolean) =>
		`Turn ${turn}${interrupted ? ' · interrupted' : ''}`,
	tab_turns: 'Turns',
	tab_tools_run: 'Tools',
	tab_context: 'Context',

	// Trace tab
	prompts: (count: number) => (count === 1 ? 'step' : 'steps'),
	failures: (count: number) => (count === 1 ? 'failure' : 'failures'),
	legend_model: 'Model',
	legend_tool: 'Tool',
	legend_failed: 'Failed',
	collapse_all: 'Collapse all',
	expand_all: 'Expand all',
	failures_only: 'Failures only',
	next_failure: 'Next failure',
	failed_badge: (count: number) => `${count} failed`,
	interrupted: 'Interrupted',
	no_end: 'no end recorded',
	span_label: (
		kind: string,
		name: string,
		time: string,
		failed: boolean,
	) => `${kind} ${name}, ${time}${failed ? ', failed' : ''}`,
	no_failures_run: 'No failures in this run.',
	no_turns: 'No turns recorded yet.',

	// Span drawer
	kind_labels: {
		run: 'Step',
		turn: 'Turn',
		model: 'Model call',
		tool: 'Tool call',
	},
	failed: 'Failed',
	no_end_event: 'No end recorded',
	stop_reason: (reason: string) => `stop reason: ${reason}`,
	input: 'Input',
	output: 'Output',
	response: 'Response',
	assistant_response: 'Assistant response',
	response_truncated: 'Response truncated to 16,000 characters.',
	no_visible_text:
		'This response contains no visible text (for example, a tool-only call).',
	no_response_interrupted:
		'No completed response was captured before the interruption.',
	started: 'Started',
	duration: 'Duration',
	status: 'Status',
	interrupted_status:
		'Interrupted · the run stopped during this turn',
	requested_model: 'Requested model',
	responding_model: 'Responding model',
	exit_code: 'Exit code',
	tokens_value: (input: string, output: string, cached: string) =>
		`${input} in · ${output} out · ${cached} cached`,
	error_output: 'Error output',
	copy_error: 'Copy error output',
	no_error_recorded: 'No error output was recorded.',
	nested_started_note:
		'Started is estimated: calls a tool made are recorded with their duration only, so they are laid out one after another.',

	// Turns tab
	turn_number: '#',
	turn_started: 'Started',
	turn_duration: 'Duration',
	turn_model_time: 'Model time',
	turn_tools: 'Tools',
	turn_tokens: 'Tokens',
	turn_cost: 'Cost',
	ended_with: 'Ended with',
	error: 'error',
	no_turns_yet: 'No completed or interrupted turns yet.',

	// Tools tab
	order_label: 'Order tool calls',
	in_order: 'In order',
	slowest_first: 'Slowest first',
	result: 'Result',
	running: 'running',
	failed_lower: 'failed',
	ok: 'ok',
	no_tool_calls_run: 'No tool calls in this run.',

	// Context tab
	run_id: 'Run id',
	workflow: 'Workflow',
	agent: 'Agent',
	first_prompt: 'First prompt',
	characters: (count: number) =>
		`${count.toLocaleString()} characters`,
	copy_fact: (label: string) => `Copy ${label.toLowerCase()}`,

	// Run cost (Werker)
	run_cost: 'Cost of this run',
	run_cost_note:
		'Model calls from the run’s usage; sandbox time and service calls from its audit events, priced from the instance’s price list.',
	model_calls: 'Model calls',
	sandbox_time: 'Sandbox time',
	service_calls: 'Service calls',
	per_step: 'Per step',
	per_model: 'Per model',
	step: 'Step',
	generation: 'Creating the work',
	outside_steps: 'Outside a step',
	step_label: (position: number, name: string, resume: number) =>
		`${position + 1}. ${name}${resume ? ` (resumed ${resume})` : ''}`,
	usage_differs: (spans: string, usage: string) =>
		`The turns add up to ${spans}; the run’s recorded usage is ${usage}. The usage figure is the run’s total; the difference is turns not recorded as spans (or spans not yet written).`,
	turns_short: (count: number) => `${count} turns`,

	// Prices (Admin → Sandboxes)
	prices_title: 'Prices',
	prices_description:
		'What sandbox time and service calls cost, in US dollars, for the cost of a run. Leave a price empty to show time or calls without one.',
	sandbox_prices: 'Sandbox time',
	cpu_second: 'Per CPU-second',
	gib_second: 'Per GiB-second',
	default_size: (cpus: number, memory_mb: number) =>
		`Runs that recorded no size are priced at ${cpus} CPU and ${memory_mb / 1024} GiB, the provider’s default.`,
	no_default_size:
		'Runs that recorded no size have no price: this adapter has no fixed default size.',
	service_prices: 'Service calls',
	service_id: 'Service id',
	per_call: 'Per call',
	add_service: 'Add a service',
	remove_service: (service: string) =>
		`Remove ${service || 'service'}`,
	save_prices: 'Save prices',
	saving_prices: 'Saving…',
	prices_saved: 'Prices saved.',
	bad_price: 'Enter a number of 0 or more, or leave it empty.',
} as const;
