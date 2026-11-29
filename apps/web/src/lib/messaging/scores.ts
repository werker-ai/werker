/** Scores: a judge's verdicts on a sample of finished runs. */
export const scores_copy = {
	tab: 'Scores',
	description:
		'A judge answers each question about a sample of finished runs, from what is stored about the run. Yes is a pass. A run can finish and still fail a score.',
	scored: 'Runs scored',
	scored_detail: (passed: number, failed: number) =>
		`${passed} passed · ${failed} failed`,
	pass_rate: 'Pass rate',
	no_verdicts: 'No verdicts yet',
	not_scored_count: (count: number) => `${count} not scored`,
	judging_cost: 'Judging cost',
	judging_cost_detail:
		'The judge’s own calls. Not part of any run’s cost.',
	add: 'Add a score',
	edit: 'Edit',
	edit_label: (name: string) => `Edit ${name}`,
	off: 'Off',
	built_in: 'Built in',
	scope: {
		all: 'Every run',
		agent: 'One agent',
		workflow: 'One workflow',
		factory: 'One factory',
	},
	scope_of: (kind: string, name: string | null) =>
		name ? `${kind}: ${name}` : `${kind} (removed)`,
	sample: (percent: number) => `${percent}% of runs`,
	passed_of: (passed: number, scored: number) =>
		`${passed} of ${scored} passed`,
	waiting: (count: number) => `${count} waiting for a worker`,
	failing_runs: 'Failing runs',
	no_failing_runs: 'No failing runs in this range.',
	no_reason: 'No reason given.',
	past_runs: 'Score the last',
	past_runs_unit: 'runs',
	past_runs_label: (name: string) =>
		`How many past runs to score for ${name}`,
	past_runs_go: 'Score',
	past_runs_going: 'Queuing…',
	past_runs_queued: (count: number) =>
		count === 0
			? 'Nothing to score: those runs already have a verdict.'
			: `${count} queued. A worker scores them; refresh to see verdicts.`,

	// The form
	new_title: 'Add a score',
	edit_title: 'Edit score',
	form_description:
		'The judge sees the task and the result, and with "Include what the run did" also each step’s report and a digest of the tool calls. It does not see files or whole transcripts.',
	name: 'Name',
	question: 'Question',
	question_hint:
		'A yes-or-no question about one run. Write it so that yes is a pass.',
	scope_label: 'Runs',
	target: {
		agent: 'Agent',
		workflow: 'Workflow',
		factory: 'Factory',
	},
	choose_target: 'Choose…',
	no_targets: 'There are none yet.',
	sample_label: 'Sample (% of runs)',
	sample_hint:
		'Each scored run is one call to the judge. Scoring past runs ignores the sample.',
	include_trace: 'Include what the run did',
	include_trace_hint:
		'Also show the judge each step, the tool calls that failed and recent tool output. Leave off for questions about the result: extra detail makes the judge less accurate.',
	enabled: 'Score new runs',
	save: 'Save',
	saving: 'Saving…',
	cancel: 'Cancel',

	// A run's page
	run_title: 'Scores',
	status: {
		pass: 'Pass',
		fail: 'Fail',
		not_scored: 'Not scored',
		queued: 'Waiting',
	},
	queued_reason: 'Waiting for a worker to score it.',
	judged_by: (judge: string) => `Judged by ${judge}`,
	judge_cost: (cost: string) => `judge cost ${cost}`,
} as const;
