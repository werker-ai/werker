import type { AbilityId } from './registry.ts';
import type { StepDecide } from './step-decide.ts';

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
	/** What done means and what was assumed, when it was shaped. */
	readonly brief?: WorkBrief | null;
};

/**
 * Equipment: the procedure an agent worked out on a run, given to its
 * later runs so they do not work it out again.
 */
export type AgentEquipment = {
	readonly id: string;
	/** Markdown: the commands, code and checks that got the job done. */
	readonly procedure: string;
	/** The run that worked it out; null if that run is gone. */
	readonly source_run_id: string | null;
	readonly created_at: string;
};

/** When a saved workflow or agent runs by itself. */
export type Schedule = {
	readonly id: string;
	readonly model_id: string;
	readonly every: 'hour' | 'day' | 'week';
	/** Minute past the hour; with `hour`, the time of day. */
	readonly minute: number;
	readonly hour: number;
	/** 0 is Sunday; used when `every` is `week`. */
	readonly weekday: number;
	/** An IANA name. */
	readonly time_zone: string;
	readonly enabled: boolean;
	/** Null while disabled. */
	readonly next_run_at: string | null;
	readonly last_run_at: string | null;
	readonly last_run_id: string | null;
	/** Why the last run could not be queued; null when it was. */
	readonly last_error: string | null;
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
	/** As `WorkflowStep.for_each`; null for an ordinary step. */
	readonly for_each?: number | null;
	/** As `WorkflowStep.decide`; null for none. */
	readonly decide?: StepDecide | null;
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
	/** What done means and what was assumed, when it was shaped. */
	readonly brief?: WorkBrief | null;
};

export type WorkflowSummary = {
	readonly id: string;
	readonly name: string;
	readonly description: string;
	readonly step_count: number;
	readonly run_count: number;
	readonly last_run_at: string | null;
	readonly created_at: string;
	readonly updated_at: string;
};

/** When generated work repeats: the fields of a schedule a plan sets. */
export type PlanSchedule = Pick<
	Schedule,
	'every' | 'minute' | 'hour' | 'weekday' | 'time_zone'
>;

/**
 * Something the work depends on, by its registry ability, with what
 * that ability needs to be told: the sites for `web`; a saved
 * connection, or the name of a service when none is connected, for a
 * service ability.
 */
export type PlanNeed = {
	readonly ability: AbilityId;
	/** Empty unless the ability is `web`. */
	readonly hosts: readonly string[];
	readonly connection: string | null;
	readonly service: string | null;
};

/**
 * A part of the request the platform cannot do: `part` is a planned
 * registry id (a trigger or an ability) or `other`.
 */
export type PlanUnsupported = {
	readonly part: string;
	readonly what: string;
};

/**
 * A need with whether the workspace's setup meets it now. `missing` says
 * what does not: no sandbox, a sandbox without a network, sites the
 * network does not allow (`hosts`), a sandbox that cannot be given keys
 * (`keys`), no bound classifier, or no such connection.
 */
export type NeedState = PlanNeed & {
	readonly ready: boolean;
	readonly missing?:
		| 'sandbox'
		| 'network'
		| 'hosts'
		| 'keys'
		| 'classifier'
		| 'connection';
};

/**
 * What stays with saved work from its brief: what "done" means and
 * what was assumed, as short lines. The steps that do the work are
 * given both.
 */
export type WorkBrief = {
	readonly done: readonly string[];
	readonly assumed: readonly string[];
};

/**
 * What a generated plan asked of the platform beyond its agents and
 * steps, and how that stands: the schedule it was given, each need
 * and whether it is ready, and what cannot be done.
 */
export type PlanReport = {
	/** `enabled` is false when a need was not ready. */
	readonly schedule:
		| (PlanSchedule & { readonly enabled: boolean })
		| null;
	readonly needs: readonly NeedState[];
	readonly unsupported: readonly PlanUnsupported[];
	/**
	 * The listed image the plan picked for the sandbox of its runs.
	 * Absent or null: the instance's default image.
	 */
	readonly sandbox_image?: string | null;
	/**
	 * What done means and what was assumed, from the brief the work was
	 * shaped with. Absent on work saved before briefs.
	 */
	readonly brief?: WorkBrief | null;
};

/**
 * What the generator defines: a workflow name, the agents it needs
 * and the steps, each naming one of those agents; and, when the
 * description asks for them, when the work repeats, what it depends
 * on, and what cannot be done.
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
	readonly schedule?: PlanSchedule | null;
	readonly needs?: readonly PlanNeed[];
	readonly unsupported?: readonly PlanUnsupported[];
	/** The listed image its sandbox starts from; null for the default. */
	readonly sandbox_image?: string | null;
};
