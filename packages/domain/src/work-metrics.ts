/**
 * Metrics per piece of work. A piece of work is one request to a
 * factory (a person's message and every member turn it set off) or,
 * anywhere else, one run. They are read from `run_totals`, which a
 * worker writes when a run pauses or ends.
 * See apps/site/src/content/docs/engineering/observability.md.
 */

import type { ObservabilityRange } from './observability.ts';

/** What a set of pieces of work is measured over. */
export const work_scope_kinds = [
	'workspace',
	'workflow',
	'agent',
	'factory',
	'room',
] as const;

export type WorkScopeKind = (typeof work_scope_kinds)[number];

/**
 * The workspace's work, or the work of one workflow, factory or room. An
 * agent's is its own runs and its turns as a factory member, each
 * counted as a piece of work.
 */
export type WorkScope =
	| { readonly kind: 'workspace' }
	| {
			readonly kind: Exclude<WorkScopeKind, 'workspace'>;
			readonly id: string;
	  };

/** The five metrics over the pieces of work that began in a period. */
export type WorkMetrics = {
	/** Pieces of work that began in the period. */
	readonly started: number;
	/** Of those, ended: done, failed or stopped. Volume. */
	readonly finished: number;
	/** Of the ended, done. Success is `done` over `finished`. */
	readonly done: number;
	/** Judge verdicts on their runs, and how many were a pass. */
	readonly scored: number;
	readonly passed: number;
	/** US dollars, of all that began. */
	readonly cost_total: number;
	/** Median and 90th percentile cost of an ended piece of work. */
	readonly cost_typical: number | null;
	readonly cost_high: number | null;
	/**
	 * Their average cost: what to multiply by to guess the cost of
	 * more of the same, where the median would leave the dear ones out.
	 */
	readonly cost_mean: number | null;
	/** False when sandbox time or service calls had no price. */
	readonly complete: boolean;
	/**
	 * Median and 90th percentile time working: model turns and
	 * top-level tool calls added up, not time spent waiting.
	 */
	readonly work_ms_typical: number | null;
	readonly work_ms_high: number | null;
	/** Times a person stepped in on the ended pieces of work. */
	readonly interventions: number;
};

/**
 * What a scope's work can be compared across: the saved version of
 * its workflow, agent or factory when the work began, the model, and
 * the task (the same thing asked again).
 */
export const work_dimensions = ['version', 'model', 'task'] as const;

export type WorkDimension = (typeof work_dimensions)[number];

/**
 * The metrics of the pieces of work that share one value of a
 * dimension. Without judge verdicts or a period before.
 */
export type WorkGroup = Omit<WorkMetrics, 'scored' | 'passed'> & {
	/**
	 * The version number, the model, or the task's hash. Null: work from
	 * before versions were kept, or with no model recorded. `mixed`: a
	 * request whose turns ran on different models.
	 */
	readonly key: string | null;
	/** A task's first line; null for the other dimensions. */
	readonly title: string | null;
	/** ISO times of the first and latest piece of work in it. */
	readonly first_started_at: string;
	readonly last_started_at: string;
};

/** The groups a comparison lists at most. */
export const work_group_limit = 20;

/** A period's metrics and those of the equal period before it. */
export type WorkMetricsPair = {
	readonly range: ObservabilityRange;
	readonly current: WorkMetrics;
	readonly previous: WorkMetrics;
};

/**
 * Ended pieces of work a period needs before a change from the period
 * before is shown: with fewer, one odd run moves the figure.
 */
export const metric_change_minimum = 5;

/** One of the five metrics, and how it moved. */
export type WorkFigure = {
	/** Null with no ended work to measure. */
	readonly value: number | null;
	/**
	 * Its change from the period before: a share of what it was (0.25
	 * is a quarter more), or for success, points (0.1 is ten points
	 * more). Null when the periods cannot be compared.
	 */
	readonly change: number | null;
};

/**
 * The five metrics as shown: volume (pieces of work ended), success
 * (share of them done, 0 to 1), cost and time (typical, per piece of
 * work) and how often a person stepped in per piece of work.
 */
export type WorkFigures = {
	readonly volume: WorkFigure;
	readonly success: WorkFigure;
	readonly cost: WorkFigure;
	readonly time: WorkFigure;
	readonly stepped_in: WorkFigure;
};

/** A scope's metrics over a range, ready to show. */
export type WorkSummary = WorkMetricsPair & {
	/** Both periods ended enough work for changes to be shown. */
	readonly comparable: boolean;
	readonly figures: WorkFigures;
};

/**
 * One room of a factory over a period: the requests sent in it.
 * Without judge verdicts, which are read per scope, not per room.
 */
export type RoomMetrics = Omit<WorkMetrics, 'scored' | 'passed'> & {
	readonly thread_id: string;
	readonly subject: string;
	readonly archived: boolean;
	/** Median member turns a request set off. */
	readonly turns_typical: number | null;
};

/** Tokens of the model turns in some work. */
export type TokenTotals = {
	readonly input_tokens: number;
	readonly output_tokens: number;
	readonly cache_read_tokens: number;
	readonly cache_write_tokens: number;
};

/**
 * What some work cost, added up from `run_totals`: each part as it
 * was priced when its run ended. Sandbox time or service calls that
 * had no price are left out of the money, and that part is not
 * complete.
 */
export type CostSums = {
	readonly model_cost: number;
	readonly sandbox_seconds: number;
	readonly sandbox_cost: number;
	readonly sandbox_complete: boolean;
	readonly service_calls: number;
	readonly service_cost: number;
	readonly service_complete: boolean;
	readonly total: number;
};

export type CostKind = 'agent' | 'workflow' | 'factory';

/**
 * One row of Observability → Costs. For a workflow or factory, `work`
 * is its pieces of work. For an agent it is the runs it took part in:
 * its model spend in each, and sandbox time and service calls only on
 * a run that was its own.
 */
export type CostRow = CostSums &
	TokenTotals & {
		readonly kind: CostKind;
		readonly id: string;
		/** Its name; the start of its ID when it no longer exists. */
		readonly name: string;
		/** The workflow, factory or agent was deleted; its costs stay. */
		readonly missing?: boolean;
		readonly work: number;
		/** Median cost of an ended piece of work; null with none. */
		readonly cost_typical: number | null;
	};

export type CostRows = {
	readonly rows: readonly CostRow[];
	readonly total: CostSums;
};

/** One agent's model spend inside a workflow's or factory's row. */
export type CostShare = TokenTotals & {
	readonly id: string;
	readonly name: string;
	readonly runs: number;
	readonly turns: number;
	readonly model_cost: number;
};

/** One piece of work in a row of Costs, newest first. */
export type CostWork = CostSums &
	TokenTotals & {
		/** The run, or the request's first message. */
		readonly work_id: string;
		/** The run to open; null for a request, opened in its room. */
		readonly run_id: string | null;
		/** The room a request was sent in, and its factory. */
		readonly thread_id: string | null;
		readonly factory_id: string | null;
		/** The first line of what was asked, shortened. */
		readonly title: string;
		readonly started_at: string;
		readonly finished: boolean;
		readonly done: boolean;
		/** Runs in it: member turns for a request, else 1. */
		readonly runs: number;
	};

/** The pieces of work a row of Costs lists when opened. */
export const cost_work_limit = 20;

/** What a row of Costs holds, read when it is opened. */
export type CostDetail = {
	/** A factory's rooms; empty otherwise. */
	readonly rooms: readonly RoomMetrics[];
	/** A workflow's or factory's model spend per agent; empty for an agent. */
	readonly agents: readonly CostShare[];
	/** Its latest pieces of work, at most `cost_work_limit`. */
	readonly work: readonly CostWork[];
};
