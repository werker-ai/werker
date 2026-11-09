export type RunStatus = 'queued' | 'running' | 'done' | 'failed';

export type WorkflowStep = {
	readonly name: string;
	readonly instructions: string;
};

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
