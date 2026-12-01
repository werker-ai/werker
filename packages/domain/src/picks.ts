import type { PlanSchedule } from './agents.ts';
import type { CreationOutcome } from './shaping.ts';

/**
 * What a person picked while describing work on /new: `@` mentions of
 * things to use and `/` commands. It is sent as data beside the
 * description, checked against the workspace, kept on the run
 * (`runs.picks`, and `runs.project_id` for the project) and given to
 * the planner as instructions. See apps/site/src/content/docs/engineering/ui.md.
 */

/** Something picked, with the name it had then, for display. */
export type PickedItem = {
	readonly id: string;
	readonly name: string;
};

/** When picked work repeats: what a schedule takes, before its zone. */
export type PickedSchedule = Pick<
	PlanSchedule,
	'every' | 'minute' | 'hour' | 'weekday'
>;

/** What the composer sends: IDs only, nothing the server trusts. */
export type RunPicksInput = {
	readonly connection_ids?: readonly string[] | undefined;
	readonly agent_ids?: readonly string[] | undefined;
	readonly workflow_ids?: readonly string[] | undefined;
	readonly project_id?: string | undefined;
	/** A starter to make the team from; it implies a team. */
	readonly starter_id?: string | undefined;
	/** `/agent`, `/workflow` or `/factory`. */
	readonly kind?: CreationOutcome | undefined;
	/** `/now`: start without shaping. */
	readonly now?: boolean | undefined;
	/** `/schedule`. */
	readonly schedule?: PickedSchedule | undefined;
};

/** The picks as kept on a run, once checked. */
export type RunPicks = {
	/**
	 * Connected services the work is to use. `search` marks one that
	 * searches the web: preferred, where the others are required.
	 */
	readonly connections: readonly (PickedItem & {
		readonly search?: boolean;
	})[];
	/** Saved agents to reuse. */
	readonly agents: readonly PickedItem[];
	/** Saved workflows to reuse. */
	readonly workflows: readonly PickedItem[];
	/** The project to work in; its ID is also `runs.project_id`. */
	readonly project: PickedItem | null;
	/**
	 * The starter the team is made from: the factory gets its members
	 * and room settings, and the planner does not write a team.
	 */
	readonly starter: PickedItem | null;
	/** What must be made; null leaves it to the planner. */
	readonly kind: CreationOutcome | null;
	/** Start with the planner's own defaults, without shaping. */
	readonly now: boolean;
	/** The schedule to save, in the person's time zone. */
	readonly schedule: PlanSchedule | null;
};

/** The most of one kind of thing a description may mention. */
export const most_picks = 8;
