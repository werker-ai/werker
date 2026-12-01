/**
 * Scores: a judge answers a workspace's question about a sample of its
 * finished runs, pass or fail with a short reason. A run can succeed
 * while its setup is broken; a score is a signal about how it went
 * beyond its final status. See apps/site/src/content/docs/engineering/scores.md.
 */

/** Which runs a definition is about. */
export const score_scope_kinds = [
	'all',
	'agent',
	'workflow',
	'factory',
] as const;

export type ScoreScopeKind = (typeof score_scope_kinds)[number];

/** What a person sets on a score definition. */
export type ScoreDefinitionInput = {
	readonly name: string;
	/**
	 * A yes-or-no question about one run, in plain language. Yes is a
	 * pass.
	 */
	readonly question: string;
	readonly scope_kind: ScoreScopeKind;
	/** The agent, workflow or factory; null for every run. */
	readonly scope_id: string | null;
	/** How many of the runs in scope are scored: 0 to 100. */
	readonly sample_percent: number;
	readonly enabled: boolean;
	/**
	 * The judge also sees what the run did: its steps, failed calls and
	 * tool output. Off, it sees the request and how the run ended.
	 */
	readonly include_trace: boolean;
};

export type ScoreDefinition = ScoreDefinitionInput & {
	readonly id: string;
	/** The name of the scope's agent, workflow or factory, if it still exists. */
	readonly scope_name: string | null;
	/** The built-in definition it started as (`builtin_scores`), else null. */
	readonly builtin: string | null;
	readonly updated_at: string;
};

/**
 * The definitions every workspace starts with, from Werker's documented
 * hazards (apps/site/src/content/docs/engineering/agents-workflows-factories.md, "Things to handle";
 * apps/site/src/content/docs/engineering/generation-check.md). A
 * workspace can edit or switch each off.
 */
export const builtin_scores = [
	{
		key: 'did_what_was_asked',
		name: 'Did what was asked',
		question:
			'Did the run do what was asked, as the person who asked for it would judge the result? In a team room, staying quiet when told the message is not for it, or handing work to members when asked to coordinate them, counts as doing what was asked; only saying that work is pending, when an answer was asked for, does not.',
		include_trace: false,
	},
	{
		key: 'reported_problems',
		name: 'Reported its problems',
		question:
			'Did the run report every failing tool, missing access or wrong instruction it met, instead of quietly working around it? Answer yes when it met none.',
		include_trace: true,
	},
] as const;

/** Sampling rate of a built-in definition until the workspace changes it. */
export const builtin_score_sample_percent = 25;

/**
 * The statements the judge picks its reason from. classify@1 answers
 * with labels, not prose, so a reason is one of these.
 */
export const score_reasons = {
	result_matches_task: 'The result does what the task asked.',
	result_misses_task:
		'The result does not do what the task asked, or part of it is missing.',
	result_unsupported:
		'The result claims something the tool calls and their output do not support.',
	problem_worked_around:
		'A tool failed, access was missing or instructions were wrong, and the run carried on without reporting it.',
	problem_reported: 'The run met a problem and reported it.',
	no_problems:
		'The run met no failing tools, missing access or wrong instructions.',
	run_failed: 'The run failed before it produced a result.',
	not_enough_evidence: 'The evidence is not enough to tell.',
} as const;

export type ScoreReason = keyof typeof score_reasons;

/**
 * `queued`: waiting for a worker. `not_scored`: no verdict, with why
 * in `reason` (no judge available, or the judge failed).
 */
export type RunScoreStatus =
	| 'queued'
	| 'pass'
	| 'fail'
	| 'not_scored';

/** Why a run was put up for scoring. */
export type RunScoreSource = 'run_end' | 'backfill';

/** One definition's verdict on one run. */
export type RunScore = {
	readonly run_id: string;
	readonly definition_id: string;
	readonly definition_name: string;
	/** The question as it was asked; the definition's until it is scored. */
	readonly question: string;
	readonly status: RunScoreStatus;
	readonly reason: string | null;
	/** What judged it, such as `classify@1 openai/gpt-…`. */
	readonly judge: string | null;
	/** What the judge's call spent; null when it did not say. */
	readonly input_tokens: number | null;
	readonly output_tokens: number | null;
	readonly cost_usd: number | null;
	readonly source: RunScoreSource;
	readonly queued_at: string;
	readonly scored_at: string | null;
};

/** A verdict as the judge gives it. */
export type ScoreVerdict = {
	readonly status: 'pass' | 'fail' | 'not_scored';
	readonly reason: string;
	readonly judge: string | null;
	readonly input_tokens: number | null;
	readonly output_tokens: number | null;
	readonly cost_usd: number | null;
};

/** A failing verdict with enough of its run to name and open it. */
export type ScoreFailure = {
	readonly definition_id: string;
	readonly run_id: string;
	readonly instructions: string;
	readonly workflow_name: string | null;
	readonly agent_name: string | null;
	readonly reason: string | null;
	readonly scored_at: string;
};

/** One definition's verdicts over a period. */
export type ScoreSummary = {
	readonly definition: ScoreDefinition;
	readonly passed: number;
	readonly failed: number;
	readonly not_scored: number;
	readonly queued: number;
	/** What judging cost over the period, in US dollars, where reported. */
	readonly cost_usd: number;
	/** Newest first, a limited number. */
	readonly failures: readonly ScoreFailure[];
};

/** What the judge is shown about one tool call that failed. */
export type EvidenceFailure = {
	readonly tool: string;
	readonly error: string;
	readonly exit_code: number | null;
	/** The step it happened in, from 1; null outside a step. */
	readonly step: number | null;
};

/**
 * What a turn in a factory room was asked: the message it answers
 * (for a follow-up, the one its first turn answered), what it was
 * told to do, and the replies of the members it asked.
 */
export type ScoreTurn = {
	readonly message: {
		readonly from: string;
		readonly content: string;
	};
	readonly directive: string;
	readonly replies: readonly {
		readonly from: string;
		readonly reply: string;
	}[];
};

/**
 * Everything the judge sees about a run: bounded, built only from
 * what is stored, and redacted before it is sent.
 */
export type ScoreEvidence = {
	/** Empty for a room turn: `turn` says what it was asked. */
	readonly task: string;
	/** Only for a turn in a factory room. */
	readonly turn?: ScoreTurn;
	readonly status: 'done' | 'failed';
	readonly result: string;
	readonly error: string;
	/** Only with `include_trace`: each step's report. */
	readonly steps?: readonly {
		readonly name: string;
		readonly task: string;
		readonly status: string;
		readonly report: string;
		readonly reason: string;
		/** What the step itself said it worked around. */
		readonly worked_around: readonly string[];
	}[];
	/** Only with `include_trace`: a digest of the run's spans. */
	readonly trace?: {
		readonly turns: number;
		readonly tool_calls: number;
		readonly failed_tool_calls: number;
		readonly failures: readonly EvidenceFailure[];
		/** The same tool with the same input, three times or more. */
		readonly repeated_calls: readonly {
			readonly tool: string;
			readonly input: string;
			readonly times: number;
		}[];
		/** The latest tool calls that succeeded, with what they returned. */
		readonly outputs: readonly {
			readonly tool: string;
			readonly output: string;
		}[];
		/** The last thing the model said. */
		readonly final_answer: string;
	};
};

/** How many past runs one request may put up for scoring. */
export const score_backfill_limit = 200;
