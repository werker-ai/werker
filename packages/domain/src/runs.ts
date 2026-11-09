export type RunStatus = 'queued' | 'running' | 'done' | 'failed';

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
	readonly is_workflow: boolean;
};

export type RunDetail = RunSummary & {
	readonly model_id: string;
	/** The saved workflow this run ran, or null. */
	readonly workflow_id: string | null;
	readonly workflow_name: string | null;
	readonly result: string | null;
	readonly error: string | null;
};

export type RunOutcome = {
	readonly status: RunStatus;
	readonly result: string | null;
	readonly error: string | null;
};

/** A progress event a run publishes for live views. */
export type RunEvent = {
	readonly id: number;
	readonly at: string;
	readonly kind: string;
	readonly text: string;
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
