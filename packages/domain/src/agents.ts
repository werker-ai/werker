/**
 * A saved agent: one job, described by standing instructions (its
 * role). Workflow steps use agents; one agent can serve many steps.
 */
export type Agent = {
	readonly id: string;
	readonly name: string;
	readonly instructions: string;
	/** The default task when this agent runs on its own. */
	readonly task: string;
	readonly created_at: string;
	readonly updated_at: string;
};

export type AgentSummary = Agent & {
	/** Saved workflows with a step that uses this agent. */
	readonly workflow_count: number;
};

/** A saved workflow step: a task done by a saved agent. */
export type SavedWorkflowStep = {
	readonly name: string;
	readonly instructions: string;
	readonly agent_id: string;
	readonly agent_name: string;
};

/** A saved workflow: ordered steps, each using an agent. */
export type Workflow = {
	readonly id: string;
	readonly name: string;
	/** What the user asked for. */
	readonly description: string;
	readonly steps: readonly SavedWorkflowStep[];
	/** The run whose generation made it; null when made by hand. */
	readonly source_run_id: string | null;
	readonly created_at: string;
	readonly updated_at: string;
};

export type WorkflowSummary = {
	readonly id: string;
	readonly name: string;
	readonly description: string;
	readonly step_count: number;
	readonly run_count: number;
	readonly last_run_at: string | null;
	readonly created_at: string;
};

/**
 * What the generator defines: a workflow name, the agents it needs
 * and the steps, each naming one of those agents.
 */
export type GeneratedWorkflow = {
	/** Older saved plans without a kind remain workflows. */
	readonly kind?: 'agent' | 'workflow';
	readonly name: string;
	readonly agents: readonly {
		readonly name: string;
		readonly instructions: string;
	}[];
	readonly steps: readonly {
		readonly name: string;
		readonly agent: string;
		readonly instructions: string;
	}[];
};
