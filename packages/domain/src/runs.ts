import type { PlanReport } from './agents.ts';

/**
 * `needs_input`: a step is blocked on something only the user can
 * give; the run waits, and the user's answer queues it again.
 */
export type RunStatus =
	| 'queued'
	| 'running'
	| 'done'
	| 'failed'
	| 'needs_input'
	| 'cancelled';

/**
 * The agent a step runs as, copied into the run when it is queued so
 * editing the saved agent does not change a run in progress. `id` is
 * the saved agent, when there is one.
 */
export type StepAgent = {
	readonly id?: string;
	readonly name: string;
	readonly instructions: string;
};

/** One step of a run's workflow: the task, and the agent doing it. */
export type WorkflowStep = {
	readonly name: string;
	readonly instructions: string;
	/** Absent for steps given by hand without an agent. */
	readonly agent?: StepAgent;
};

/** The steps a run executes (`runs.workflow`). */
export type WorkflowInput = {
	readonly steps: readonly WorkflowStep[];
};

export type RunSummary = {
	readonly id: string;
	readonly status: RunStatus;
	readonly instructions: string;
	readonly attempts: number;
	readonly queued_at: string;
	/** When a worker first claimed it; null while it waits in the queue. */
	readonly started_at: string | null;
	/** When it ended or was stopped; null until then. */
	readonly finished_at: string | null;
	readonly is_workflow: boolean;
	readonly is_generating: boolean;
	readonly workflow_id: string | null;
	readonly workflow_name: string | null;
	readonly agent_id: string | null;
	readonly agent_name: string | null;
	/** Steps in its workflow; 0 for an agent run or before generation. */
	readonly steps_total: number;
	/** Steps that have reported done. */
	readonly steps_done: number;
};

/**
 * A tenant's runs in numbers, counted over all of them (not only the
 * latest listed).
 */
export type RunOverview = {
	/** Runs queued on each of the last 14 days, oldest first, by how they stand now. */
	readonly days: readonly {
		/** `YYYY-MM-DD` in the viewer's time zone. */
		readonly date: string;
		readonly done: number;
		readonly failed: number;
		readonly stopped: number;
		/** Waiting for the user. */
		readonly waiting: number;
		/** Queued or running. */
		readonly active: number;
	}[];
	/** Runs queued in the last 7 days. */
	readonly week: {
		readonly runs: number;
		readonly done: number;
		readonly failed: number;
		/** Median time from start to finish of the done ones; null with none. */
		readonly median_seconds: number | null;
	};
	/** Saved workflows and agents, most recently run first (up to 6). */
	readonly saved: readonly {
		readonly kind: 'workflow' | 'agent';
		readonly id: string;
		readonly name: string;
		readonly run_count: number;
		/** Null when it has never run. */
		readonly last_run_id: string | null;
		readonly last_run_status: RunStatus | null;
		readonly last_run_at: string | null;
	}[];
};

/** What a run spent on one model. */
export type RunUsage = {
	/** `provider/model`, as the harness reports it. */
	readonly model: string;
	readonly input_tokens: number;
	readonly output_tokens: number;
	readonly cache_read_tokens: number;
	readonly cache_write_tokens: number;
	/** US dollars at the provider catalog's prices; 0 when it has none. */
	readonly cost: number;
};

/** A tenant's spend over the last 30 days. */
export type UsageOverview = {
	/** Oldest first; a run's spend counts on the day it was queued. */
	readonly days: readonly {
		/** `YYYY-MM-DD` in the viewer's time zone. */
		readonly date: string;
		readonly input_tokens: number;
		readonly output_tokens: number;
		readonly cost: number;
		readonly runs: number;
	}[];
	/** Most spent first. */
	readonly models: readonly {
		readonly model: string;
		readonly runs: number;
		readonly input_tokens: number;
		readonly output_tokens: number;
		readonly cache_read_tokens: number;
		readonly cost: number;
	}[];
	/** The 10 runs that spent most. */
	readonly runs: readonly {
		readonly id: string;
		readonly name: string | null;
		readonly instructions: string;
		readonly status: RunStatus;
		readonly queued_at: string;
		readonly input_tokens: number;
		readonly output_tokens: number;
		readonly cost: number;
	}[];
};

export type RunDetail = RunSummary & {
	readonly resumes?: number;
	readonly model_id: string;
	readonly result: string | null;
	readonly error: string | null;
	/** What the run is waiting for, while it is `needs_input`. */
	readonly needs: string | null;
};

export type RunOutcome = {
	/** Pause generation, incremented whenever an answer is accepted. */
	readonly resumes?: number;
	readonly status: RunStatus;
	/** Markdown: the last step's summary, or an agent run's answer. */
	readonly result: string | null;
	readonly error: string | null;
	/** What the run is waiting for, while it is `needs_input`. */
	readonly needs: string | null;
	readonly started_at: string | null;
	readonly finished_at: string | null;
};

/**
 * How a workflow step ended, as it reported with `finish_step`.
 * `needs_input` stops the run until the user answers `reason`.
 */
export type StepStatus = 'done' | 'failed' | 'needs_input';

/** A file a step produced, copied out of the run's sandbox. */
export type RunFile = {
	readonly id: string;
	/** Which step made it (0-based) and in which resume of the run. */
	readonly position: number;
	readonly resume: number;
	/** Where it was in the sandbox, such as /work/report.csv. */
	readonly path: string;
	readonly name: string;
	readonly media_type: string;
	readonly size: number;
};

/** A run's file in a list of every run's files. */
export type TenantFile = RunFile & {
	readonly created_at: string;
	readonly run_id: string;
	/** The run's saved workflow or agent; null when it has neither. */
	readonly run_name: string | null;
	readonly run_instructions: string;
	/** The step that made it; null if its report is gone. */
	readonly step_name: string | null;
};

/** What a finished step hands to the steps after it. */
export type StepOutput = {
	readonly name: string;
	/** Markdown. */
	readonly summary: string;
	/** Sandbox paths of the files it produced. */
	readonly files: readonly string[];
};

/**
 * Where a run stopped for input (`runs.pause`): the step that asked,
 * what it asked, the outputs before it, and the user's answer once
 * given.
 */
export type RunPause = {
	readonly index: number;
	readonly needs: string;
	readonly outputs: readonly StepOutput[];
	readonly answer?: string;
	/** Earlier answered questions from this step, oldest first. */
	readonly history?: readonly {
		readonly needs: string;
		readonly answer: string;
	}[];
};

/** One step's report, with the files it produced. */
export type StepResult = {
	readonly position: number;
	readonly resume: number;
	readonly name: string;
	readonly status: StepStatus;
	/** Markdown. */
	readonly summary: string;
	/** What it needs from the user, or why it failed. */
	readonly reason: string | null;
	readonly files: readonly RunFile[];
};

/**
 * What a workflow event is about, beside its text: views read this to
 * follow the steps and never parse the text. Step indexes are 0-based.
 */
export type RunEventData =
	| { readonly type: 'generating' }
	| {
			readonly type: 'generated';
			readonly steps: readonly {
				readonly name: string;
				readonly instructions: string;
			}[];
	  }
	| {
			/** What the plan asked of the platform, and how that stands. */
			readonly type: 'plan';
			readonly plan: PlanReport;
			/** The saved item the plan belongs to, for its links. */
			readonly saved:
				| { readonly workflow_id: string }
				| { readonly agent_id: string };
	  }
	| {
			readonly type: 'step';
			readonly index: number;
			readonly name: string;
			readonly change:
				| 'started'
				| 'resumed'
				| 'done'
				| 'failed'
				| 'needs_input';
			/** Why it failed, or what it needs. */
			readonly reason?: string;
	  }
	| {
			readonly type: 'step_output';
			readonly index: number;
			readonly name: string;
			/** Markdown. */
			readonly summary: string;
	  };

/** A progress event a run publishes for live views. */
export type RunEvent = {
	readonly id: number;
	readonly at: string;
	readonly kind: string;
	readonly text: string;
	/** Null for transcript and status events. */
	readonly data: RunEventData | null;
};

/** A chat model a tenant's connections offer, for picking a run's model. */
export type RunModel = {
	readonly id: string;
	readonly label: string;
	/** The connection's adapter, e.g. `openai`. */
	readonly adapter: string;
};

/**
 * A chat model in the tenant's model settings: whether its provider
 * says the key can use it, and whether the tenant allows it.
 */
export type TenantModel = RunModel & {
	/** The connection a run with this model uses. */
	readonly connection_id: string;
	/** Null until the connection's models have been checked. */
	readonly available: boolean | null;
	readonly allowed: boolean;
};

/** A model connection's last check of which models its key can use. */
export type ModelCheckStatus = {
	readonly connection_id: string;
	readonly adapter: string;
	/** Null before the first check. */
	readonly checked_at: string | null;
	/** Why the last check failed; null when it worked. */
	readonly error: string | null;
};

/** A tenant's models, for its admins. */
export type TenantModels = {
	readonly checks: readonly ModelCheckStatus[];
	readonly models: readonly TenantModel[];
	/** False while every available model is allowed. */
	readonly restricted: boolean;
};
