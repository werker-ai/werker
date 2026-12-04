import type { NeedState, PlanReport, WorkBrief } from './agents.ts';
import type { RunOutcomeLabel } from './outcomes.ts';
import type { RunPicks } from './picks.ts';
import type { SavedOffer } from './saved-offers.ts';
import type { CreationQuestion, Shaping } from './shaping.ts';
import type { StepDecide } from './step-decide.ts';

/**
 * `needs_input`: a step is blocked on something only the user can
 * give; the run waits, and the user's answer queues it again.
 */
export const run_statuses = [
	'queued',
	'running',
	'done',
	'failed',
	'needs_input',
	'cancelled',
] as const;

export type RunStatus = (typeof run_statuses)[number];

/** Work in progress: not ended, whether running or waiting for the user. */
export const active_run_statuses = [
	'queued',
	'running',
	'needs_input',
] as const satisfies readonly RunStatus[];

/** Being worked on now: waiting for a worker or running. */
export const working_run_statuses = [
	'queued',
	'running',
] as const satisfies readonly RunStatus[];

/** Ended, one way or another. */
export const finished_run_statuses = [
	'done',
	'failed',
	'cancelled',
] as const satisfies readonly RunStatus[];

/** Stopped in a way that has an outcome: not running, not cancelled. */
export const outcome_run_statuses = [
	'done',
	'failed',
	'needs_input',
] as const satisfies readonly RunStatus[];

/** Whether a status is in one of the groups above. */
export const status_in = (
	group: readonly RunStatus[],
	status: string,
): boolean => group.some((each) => each === status);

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
	/**
	 * Run once per item the step before it lists, this many jobs at
	 * once at most; absent for an ordinary step.
	 */
	readonly for_each?: number;
	/** The question asked after it is done; absent for none. */
	readonly decide?: StepDecide;
};

/** The steps a run executes (`runs.workflow`). */
export type WorkflowInput = {
	readonly steps: readonly WorkflowStep[];
	/**
	 * What done means and what was assumed, from the brief the work was
	 * shaped with; every step is given it.
	 */
	readonly brief?: WorkBrief | null;
};

export type RunSummary = {
	readonly id: string;
	readonly status: RunStatus;
	/** What it came to; null until labelled or when unsettled. */
	readonly outcome?: RunOutcomeLabel | null;
	readonly instructions: string;
	readonly attempts: number;
	readonly queued_at: string;
	/** When a worker first claimed it; null while it waits in the queue. */
	readonly started_at: string | null;
	/** When it ended or was stopped; null until then. */
	readonly finished_at: string | null;
	readonly is_workflow: boolean;
	readonly is_generating: boolean;
	/**
	 * It proposed a change to a starter or a factory's
	 * team. It is not run again: its page asks again.
	 */
	readonly is_starter_change?: boolean;
	/** The room a factory member's turn is in; null for any other run. */
	readonly thread_id?: string | null;
	readonly workflow_id: string | null;
	readonly workflow_name: string | null;
	readonly agent_id: string | null;
	readonly agent_name: string | null;
	/** Steps in its workflow; 0 for an agent run or before generation. */
	readonly steps_total: number;
	/** Steps that have reported done. */
	readonly steps_done: number;
	/**
	 * Things its done steps said they worked around (`StepAccount`),
	 * added up; absent where a list of runs does not read it.
	 */
	readonly worked_around?: number;
};

/**
 * A workspace's runs in numbers, counted over all of them (not only the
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

/** A workspace's spend over the last 30 days. */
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
	/**
	 * What each model cost on each day, for the days it cost anything;
	 * oldest first. Days as in `days`.
	 */
	readonly day_costs: readonly {
		readonly date: string;
		readonly model: string;
		readonly cost: number;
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
	/** When it was archived (left out of lists of runs); null if not. */
	readonly archived_at: string | null;
	/**
	 * What creation asked, one per field, while a described run waits
	 * before its work is saved; null when a step asked, or nothing is.
	 */
	readonly questions?: readonly CreationQuestion[] | null;
	/**
	 * What the work being created needs that is not set up, while its
	 * run waits for that before anything is saved; null otherwise.
	 */
	readonly setup?: readonly NeedState[] | null;
	/** Where shaping stands, for a described run that has stopped once. */
	readonly shaping?: Shaping | null;
	/** Saved work creation offers to run instead; null for none. */
	readonly offers?: readonly SavedOffer[] | null;
	/** The work is shaped with the person before it is saved. */
	readonly shape?: boolean;
	/** What the person picked when they described the work, if anything. */
	readonly picks?: RunPicks | null;
};

/** A run in an agent's or workflow's list, with the model it ran on. */
export type ItemRun = RunSummary & { readonly model_id: string };

/** A run waiting for the person, as the decisions list shows it. */
export type DecisionRun = RunDetail & {
	readonly factory_id: string | null;
	readonly thread_id: string | null;
	/** The room message a factory turn answers, not its prompt. */
	readonly request: string | null;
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
	/** What creation asked, one per field; null when a step asked. */
	readonly questions?: readonly CreationQuestion[] | null;
	/** Needs that are not set up, while the run waits for them. */
	readonly setup?: readonly NeedState[] | null;
	/** Where shaping stands, for a described run that has stopped once. */
	readonly shaping?: Shaping | null;
	/** Saved work creation offers to run instead; null for none. */
	readonly offers?: readonly SavedOffer[] | null;
	readonly started_at: string | null;
	readonly finished_at: string | null;
};

/**
 * How a workflow step ended, as it reported with `finish_step`.
 * `needs_input` stops the run until the user answers `reason`.
 */
export type StepStatus = 'done' | 'failed' | 'needs_input';

/** A file a step named in its result: a file of its run's project. */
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

/** What a finished step hands to the steps after it. */
export type StepOutput = {
	readonly name: string;
	/** Markdown. */
	readonly summary: string;
	/** Sandbox paths of the files it produced. */
	readonly files: readonly string[];
};

/**
 * A done step's own account of its work, for the person who has to
 * trust the result: short lines, each list empty when the step had
 * nothing to say.
 */
export type StepAccount = {
	/** What it checked, and how: the evidence behind the summary. */
	readonly checked: readonly string[];
	/** What it took as true without checking. */
	readonly assumed: readonly string[];
	/**
	 * What did not work and what it did instead: a failed tool, missing
	 * access, a substitution.
	 */
	readonly worked_around: readonly string[];
};

/**
 * What a person did to a run after it was queued, counted from the
 * audit log's events by signed-in people (`source = 'user'`).
 */
export type RunInterventions = {
	/** Questions answered and setup stops continued (`run.answered`). */
	readonly answers: number;
	/** Times a person stopped it (`run.cancelled`). */
	readonly stops: number;
	/** Times a person ran it again after it failed (`run.queued`). */
	readonly reruns: number;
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
	/** Null when the step gave no account, or did not finish as done. */
	readonly account: StepAccount | null;
	readonly files: readonly RunFile[];
};

/**
 * What a workflow event is about, beside its text: views read this to
 * follow the steps and never parse the text. Step indexes are 0-based.
 */
export type RunEventData =
	| { readonly type: 'generating' }
	| {
			/**
			 * One line of what creation is doing while it turns a
			 * description into saved work, for the page that follows it.
			 * Events with the same `line` are one line as it grows: the
			 * latest replaces the earlier ones.
			 */
			readonly type: 'creation';
			readonly line: string;
			/**
			 * `thinking`: the generator is reasoning; `text` is empty,
			 * as what it reasons is not shown (runs before 2026-11-29
			 * stored it, and the page ignores it). `saying`: what the generator says it is doing. `looking`:
			 * it is reading what is connected (`looked`). `lookup`: it is
			 * looking something up on the web; `text` says what. `brief`:
			 * it stopped with a brief to approve. `asked`: it
			 * stopped for details only the person can give; `text` is what
			 * it asked. `setup`: it stopped because the work needs something
			 * that is not set up; `text` says what. `refused`: the work cannot be created; `text` says
			 * why.
			 */
			readonly kind:
				| 'thinking'
				| 'saying'
				| 'looking'
				| 'lookup'
				| 'brief'
				| 'asked'
				| 'setup'
				| 'refused';
			/** Plain text; empty for `looking`. */
			readonly text: string;
			/** False while the line is still being written or done. */
			readonly done: boolean;
			/**
			 * For `looking`: each thing read so far. `connection` is the
			 * saved connection's name, or null for the list of connections.
			 */
			readonly looked?: readonly {
				readonly connection: string | null;
			}[];
	  }
	| {
			readonly type: 'generated';
			readonly steps: readonly {
				readonly name: string;
				readonly instructions: string;
			}[];
	  }
	| {
			/**
			 * Creation decided the work is a team's: it made this factory
			 * instead of an agent or workflow. Its team is written next,
			 * by a run of its own.
			 */
			readonly type: 'factory';
			readonly factory_id: string;
			readonly name: string;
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
				| 'needs_input'
				| 'decided'
				| 'skipped';
			/** Why it failed, what it needs, or what was decided and why. */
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

/** A chat model a workspace's connections offer, for picking a run's model. */
export type RunModel = {
	readonly id: string;
	readonly label: string;
	/** The connection's adapter, e.g. `openai`. */
	readonly adapter: string;
};

/**
 * A chat model in the workspace's model settings: whether its provider
 * says the key can use it, and whether the workspace allows it.
 */
export type WorkspaceModel = RunModel & {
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

/** A workspace's models, for its admins. */
export type WorkspaceModels = {
	readonly checks: readonly ModelCheckStatus[];
	readonly models: readonly WorkspaceModel[];
	/** False while every available model is allowed. */
	readonly restricted: boolean;
};
