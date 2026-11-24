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
		'What work cost over the range: model calls, sandbox time and service calls. Sandbox time and calls are priced from the instance’s price list; without a price they are shown as time or calls only. Stepped in / run is how often a person had to answer a run, stop it or run it again after it failed.',
	by_agent: 'By agent',
	by_workflow: 'By workflow',
	by_factory: 'By factory',
	by_agent_note:
		'Model spend is split by the agent each step ran as. Sandbox time, service calls and the times a person stepped in count only for a run that had one agent.',
	name: 'Name',
	runs_head: 'Runs',
	model_cost: 'Model',
	sandbox: 'Sandbox',
	services: 'Services',
	total: 'Total',
	stepped_in: 'Stepped in / run',
	stepped_in_title: (count: number) =>
		`Times a person answered a run, stopped it or ran it again after it failed: ${count} in this range.`,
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
