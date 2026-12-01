/**
 * The five metrics per piece of work, a factory's rooms, and the
 * costs table. See apps/site/src/content/docs/engineering/observability.md for what each one counts.
 */
export const metrics_copy = {
	// What a piece of work is called, by what is being measured.
	nouns: {
		workspace: 'pieces of work',
		workflow: 'runs',
		agent: 'runs',
		factory: 'requests',
		room: 'requests',
	},
	heading: (noun: string, range: string) =>
		`${noun.charAt(0).toUpperCase()}${noun.slice(1)}, ${range}`,
	none: (noun: string, range: string) =>
		`No ${noun} in the ${range}.`,
	empty_value: '—',

	volume: 'Finished',
	volume_title:
		'Work that began in the period and has ended: done, failed or stopped.',
	began: (count: number) => `${count} began`,

	success: 'Succeeded',
	success_title:
		'The share of finished work that ended done. The judge’s figure is the pass rate of the runs it scored.',
	judged: (passed: number, scored: number) =>
		`Judge passed ${passed} of ${scored}`,
	not_judged: 'None judged',

	cost: 'Typical cost',
	cost_title:
		'The median cost of a finished piece of work: model calls, sandbox time and service calls, as priced when it ended. High is the 90th percentile.',
	time: 'Typical time working',
	time_title:
		'The median time spent in model calls and tools, not waiting for a person. High is the 90th percentile.',
	high: (value: string) => `high ${value}`,
	in_all: (value: string) => `${value} in all`,
	incomplete:
		'Some sandbox time or service calls had no price when the work ended and are left out.',

	stepped_in: 'Stepped in',
	stepped_in_title:
		'Times a person answered, stopped or reran, per finished piece of work.',
	per: (noun: string) => `per ${noun}`,
	times: (count: number) =>
		count === 1 ? '1 time' : `${count} times`,

	change_title: (range: string) => `Against the ${range} before`,
	points: (value: string) => `${value} pts`,
	too_few: (minimum: number) =>
		`Changes from the period before show once both periods have ${minimum} finished.`,

	projection: (
		count: number,
		noun: string,
		each: string,
		hundred: string,
		thousand: string,
	) =>
		`At the average of these ${count} ${noun} (${each} each), 100 more would cost about ${hundred} and 1,000 about ${thousand}.`,

	// Comparing a scope's work by version, model or task
	compare: 'Compare',
	compare_by: 'Compare by',
	compare_note:
		'The same metrics, split by what the work can be compared across. A version is the saved version of this workflow, agent or factory when the work began, so an edit shows as a new row.',
	dimensions: { version: 'Version', model: 'Model', task: 'Task' },
	compare_label: 'Metrics compared',
	compare_noun: 'groups',
	version: (number: string) => `Version ${number}`,
	no_version: 'Before the first saved version',
	no_model: 'Not recorded',
	mixed_models: 'More than one model',
	used: (first: string, last: string) =>
		first === last ? first : `${first} to ${last}`,
	no_groups: 'Nothing to compare in this period.',
	per_piece: 'Stepped in',

	// A factory's rooms
	rooms: 'Rooms',
	rooms_note:
		'What the requests sent in each room came to. A room whose requests cost more or take more turns than the others is one to look at; rooms doing different work differ for good reasons.',
	rooms_label: 'Cost per room',
	rooms_noun: 'rooms',
	room: 'Room',
	archived: 'Archived',
	requests: 'Requests',
	typical_cost: 'Typical cost',
	high_cost: 'High',
	typical_turns: 'Turns',
	typical_turns_title: 'Median member turns a request set off.',
	typical_time: 'Time working',
	total: 'Total',
	no_rooms: 'No requests in this period.',

	// Costs table
	costs_description:
		'What work cost over the range, as priced when each run ended: model calls, sandbox time and service calls. Open a row for where its money went.',
	costs_table: 'Cost per workflow, factory and agent',
	costs_noun: 'rows',
	name: 'Name',
	kind: 'Type',
	kinds: { agent: 'Agent', workflow: 'Workflow', factory: 'Factory' },
	// A row whose factory was deleted: its costs stay.
	deleted_factory: 'Deleted factory',
	work: 'Work',
	work_title:
		'Pieces of work: a workflow’s runs, a factory’s requests, the runs an agent took part in.',
	typical: 'Typical cost',
	no_rows: 'Nothing in this range.',
	all_work: 'Total',
	model_calls: 'Model calls',
	sandbox_time: 'Sandbox time',
	service_calls: 'Service calls',
	seconds: (value: string) => `${value} s`,
	calls: (count: number) => `${count} calls`,
	no_price: 'no price set',
	partly_priced: 'Some of it had no price set and is left out.',
	tokens: (input: string, output: string, cached: string) =>
		`${input} tokens in · ${output} out · ${cached} from cache`,
	agent_note:
		'This agent’s model spend in every run it took part in; sandbox time and service calls only for runs of its own. Its spend is also in the row of the workflow or factory.',
	loading: 'Loading…',
	agents: 'Spend per agent',
	agents_note:
		'Model spend only: sandbox time and service calls belong to the run, not to one agent.',
	agent: 'Agent',
	runs: 'Runs',
	turns: 'Turns',
	tokens_in: 'Tokens in',
	tokens_out: 'Tokens out',
	model: 'Model',
	latest: (noun: string) => `Latest ${noun}`,
	latest_limit: (shown: number, all: number, noun: string) =>
		`The latest ${shown} of ${all} ${noun}.`,
	what: 'Asked',
	started: 'Started',
	outcome: 'Outcome',
	outcomes: { done: 'Done', ended: 'Not done', open: 'Not finished' },
	member_turns: 'Turns',
} as const;
