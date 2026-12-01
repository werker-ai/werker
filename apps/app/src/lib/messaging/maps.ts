import type { app_map } from '../maps/app-map.generated.ts';
import type {
	ProcessLinkLabel,
	ProcessRow,
	ProcessStageId,
} from '../maps/process-map.ts';
import type { MapKind, StageCopy } from '../maps/types.ts';

/** The "How it works" page: two maps of Werker, drawn from its own code. */
export const maps_copy = {
	nav: 'How it works',
	nav_group: 'Help',
	title: 'How it works',
	description:
		'Two maps of Werker: how a piece of work moves through it, and how the code is put together. Records, tools and what is planned are read from the code as it is now.',
	tabs_label: 'Maps',
	tab_process: 'How work moves',
	tab_app: 'How the code fits',
	process_label: 'How work moves through Werker',
	app_label: 'How Werker’s code fits together',
	process_intro:
		'Read each row left to right. A card is one stage; choose it to see what it creates, what it uses and where to read more.',
	app_intro:
		'Each card is a package. An arrow points from a package to one it may import; a faint arrow is one it could also reach through another. Callers are on the left. Choose a card to pick out its own arrows.',
	stages_heading: 'Every stage',
	packages_heading: 'Every package',
	legend: 'Show',
	show: (kind: string) => `Show ${kind}`,
	details: 'The chosen stage',
	details_empty:
		'Choose a card on the map to see what it creates and uses.',
	close_details: 'Close the details',
	open_page: 'Open the page',
	planned: 'Planned',
	not_offered: 'Built, not offered to the generator',
	statuses: 'Run status here',
	records: 'Records',
	tables: 'Tables',
	created_by: (who: string) => `Created by ${who}`,
	tools: 'Tools',
	abilities: 'Abilities',
	triggers: 'Starts work',
	adapters: 'Adapters',
	depends_on: 'May import',
	depends_on_nothing: 'Imports no other package',
	owns: 'Only this package may use',
	runtime_agnostic: 'No Node built-ins: runs anywhere',
	sources: 'Read more',
	kinds: {
		person: 'You',
		app: 'Web app',
		worker: 'Worker',
		sandbox: 'Sandbox',
		package: 'Package',
	} satisfies Record<MapKind, string>,
	rows: {
		set_up: 'Set up',
		create: 'Describe',
		start: 'Start a run',
		work: 'Do the work',
		follow: 'Follow',
		factories: 'Factories',
	} satisfies Record<ProcessRow, string>,
	links: {
		ready: 'what is ready',
		missing: 'missing',
		answers: 'answers',
		next_step: 'next step',
		asks: 'asks you',
		resumes: 'your answer',
		is_a_run: 'each turn is a run',
		replies: 'reply posted',
	} satisfies Record<ProcessLinkLabel, string>,
	stages: {
		sign_in: {
			title: 'Sign in to a workspace',
			summary:
				'Everything belongs to a workspace. Your role there decides what you may see and change.',
		},
		connect: {
			title: 'Connect models and services',
			summary:
				'An admin adds a key or token for a model provider, GitHub, an HTTP API or an MCP server. Werker checks it and stores it encrypted.',
		},
		sandbox_settings: {
			title: 'Choose where code runs',
			summary:
				'An instance admin picks the sandbox provider, its limits and what a sandbox may reach on the network.',
		},
		describe: {
			title: 'Describe the work',
			summary:
				'You type what you want and pick a model. That queues a run whose first job is to work out what to build.',
		},
		generate: {
			title: 'Work out what to build',
			summary:
				'A generator reads the description and your saved agents, then defines one agent, or a workflow of ordered steps.',
		},
		plan: {
			title: 'Check what it needs',
			summary:
				'The plan lists what the work depends on. Each need is marked ready or missing; parts Werker cannot do yet are listed, and the rest is still built.',
		},
		creation_pause: {
			title: 'Answer or set up',
			summary:
				'When only you can supply something, or a service or sandbox is missing, nothing is saved. The run waits for you, then creation starts again.',
		},
		save: {
			title: 'Save the agent or workflow',
			summary:
				'The worker saves what was defined, with a schedule if the work repeats, then runs it once without a review step.',
		},
		incoming_work: {
			title: 'Incoming work',
			summary:
				'Work that starts from something arriving, such as a new issue.',
		},
		schedule: {
			title: 'Run on a schedule',
			summary:
				'Every worker looks for due schedules every 30 seconds and queues the saved definition as it is at that moment.',
		},
		queue: {
			title: 'Queue the run',
			summary:
				'A run is a row in Postgres. Run, Run again, a schedule and an answer all queue one the same way.',
		},
		claim: {
			title: 'A worker claims it',
			summary:
				'One statement claims the oldest run a workspace’s limit allows. The worker holds a 30 second lease and renews it while it works.',
		},
		sandbox: {
			title: 'Its own sandbox',
			summary:
				'Each run gets a sandbox, created for it and deleted after. Code, files and network access happen there, never in the worker.',
		},
		step: {
			title: 'An agent does a step',
			summary:
				'Each step is a conversation with its agent’s instructions and tools. It gets the step before’s summary and files, and the agent’s saved procedure.',
		},
		step_result: {
			title: 'The step reports',
			summary:
				'A step ends done, with a summary and files to keep; needing your input; or failed, which fails the run.',
		},
		answer: {
			title: 'You answer',
			summary:
				'A waiting run shows in Decisions with its question. Your answer queues it again and that step starts over.',
		},
		result: {
			title: 'Result and files',
			summary:
				'The last step’s summary is the run’s result. You can run it again, stop it, or archive it once it has finished.',
		},
		audit: {
			title: 'Who did what',
			summary:
				'What people, the system and agents did is written as it happens, and shown to roles that may view the audit.',
		},
		history: {
			title: 'Versions',
			summary:
				'Each saved change to an agent, workflow, factory or preset is kept with who made it, and can be restored.',
		},
		live: {
			title: 'Live updates',
			summary:
				'A database notification says something changed; the page re-reads it. Run pages and the sidebar follow along without a refresh.',
		},
		observe: {
			title: 'Cost, traces and scores',
			summary:
				'Each turn and tool call is recorded with its time, tokens and cost. Scores grade finished runs against your questions.',
		},
		factory: {
			title: 'Create a factory',
			summary:
				'A factory is a standing team: a lead and specialists, each a saved agent, started from presets or your own starter.',
		},
		team_change: {
			title: 'Change the team by asking',
			summary:
				'A run with one tool proposes the team after a request, shown as a diff to apply or discard. A new factory’s team is fitted to its brief this way and applied at once. It has no sandbox.',
		},
		room: {
			title: 'Talk in a room',
			summary:
				'A conversation addresses one member, several, or everyone. Members already in the room read along.',
		},
		turn: {
			title: 'A member takes a turn',
			summary:
				'One run answers one message, and its final report is posted to the room. A member can ask others or open a new room.',
		},
	} satisfies Record<ProcessStageId, StageCopy>,
	packages: {
		'@werkerai/app': {
			title: 'app',
			summary:
				'The SvelteKit app and its Node server. Pages call use cases in core and hold no database access.',
		},
		'@werkerai/scripts': {
			title: 'scripts',
			summary:
				'Runs a script an assistant wrote over MCP, in a process of its own with nothing but the functions it is given.',
		},
		'@werkerai/worker': {
			title: 'worker',
			summary:
				'A small process that starts the run engine, plus the operator scripts: enqueue, connect, add a user, seed.',
		},
		'@werkerai/cli': {
			title: 'cli',
			summary:
				'The published command, werker. It starts and manages work in a Werker over its HTTP API, with an API key.',
		},
		'@werkerai/site': {
			title: 'site',
			summary:
				'The public site: the landing page, the pages about Werker, the docs and the blog, prerendered, and the waiting list. No database or sign-in.',
		},
		'@werkerai/core': {
			title: 'core',
			summary:
				'The use cases both apps call: queue and read runs, schedules, connections, factories, sign-in and permissions.',
		},
		'@werkerai/runtime': {
			title: 'runtime',
			summary:
				'The run engine: claims runs from the queue, runs them as durable conversations, and records events, steps and files.',
		},
		'@werkerai/auth': {
			title: 'auth',
			summary:
				'Sign-in, sessions, workspaces and roles. A workspace is a Better Auth organization.',
		},
		'@werkerai/connections': {
			title: 'connections',
			summary:
				'Adapters for model providers, services and sandboxes, stored secrets, and the tools a run is given.',
		},
		'@werkerai/db': {
			title: 'db',
			summary:
				'All SQL: the pool, workspace-scoped transactions with row-level security, migrations, and the queue’s queries.',
		},
		'@werkerai/rules': {
			title: 'rules',
			summary:
				'Decisions with no side effects, such as whether a plan’s needs are ready and what a run cost.',
		},
		'@werkerai/ui': {
			title: 'ui',
			summary:
				'The theme, the logo and the shadcn-svelte primitives the web apps are built from. No Werker dependencies.',
		},
		'@werkerai/domain': {
			title: 'domain',
			summary:
				'Shared types and the registry of everything the platform has. Depends on nothing.',
		},
	} satisfies Record<keyof typeof app_map, StageCopy>,
};
