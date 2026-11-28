/**
 * Starters as they evolve: how the factories made from one have done,
 * which of them have changed their team since, and changes to a
 * starter proposed by a model from a person's request, shown as a
 * diff before anything is saved. See docs/ui.md "Starters".
 */

import type {
	FactoryRole,
	FactoryStarter,
	FactoryStarterContent,
} from './factories.ts';
import type { RunEvent } from './runs.ts';
import type { VersionChange } from './versions.ts';

/**
 * How the factories made from (or linked to) a starter have done, over
 * all their requests. `enough` is false while too few requests have
 * finished to say; the figures are then still given but not to be
 * read as a result.
 */
export type StarterOutcomes = {
	/** Factories whose `starter_id` is this starter. */
	readonly factories: number;
	/** Requests to those factories that ended: done, failed or stopped. */
	readonly finished: number;
	/** Of the ended, done. */
	readonly done: number;
	/** `done / finished`, 0 to 1; null when none finished. */
	readonly succeeded: number | null;
	/** Median cost of an ended request in US dollars; null when none. */
	readonly cost_typical: number | null;
	/** False when sandbox time or service calls had no price. */
	readonly complete: boolean;
	readonly enough: boolean;
};

/** One factory made from a starter whose team differs from it now. */
export type StarterDrift = {
	readonly factory_id: string;
	readonly factory_name: string;
	/**
	 * From the starter to the factory's team now: members by name, then
	 * by place; room settings with `part: null`.
	 */
	readonly changes: readonly VersionChange[];
};

/** A starter as the presets page lists it. */
export type StarterOverview = FactoryStarter & {
	readonly outcomes: StarterOutcomes;
	/** The factories made from it whose team differs; empty when none. */
	readonly drift: readonly StarterDrift[];
};

/** What the model proposes: the starter's team as it would be after. */
export type StarterProposal = {
	readonly content: FactoryStarterContent;
	/** One or two sentences from the model: what it changed and why. */
	readonly summary: string;
};

/**
 * - `working`: the run is queued or running.
 * - `proposed`: a proposal waits to be applied or discarded.
 * - `applied`, `discarded`: decided.
 * - `failed`: the run failed or could not be queued; `error` says why.
 */
export const starter_change_statuses = [
	'working',
	'proposed',
	'applied',
	'discarded',
	'failed',
] as const;

export type StarterChangeStatus =
	(typeof starter_change_statuses)[number];

/** What a change by asking changes. */
export type ChangeTarget =
	| { readonly kind: 'starter'; readonly id: string }
	| { readonly kind: 'factory'; readonly id: string }
	| { readonly kind: 'presets' };

/**
 * A request to change a starter, the role presets or a factory's team
 * by asking, and how it stands.
 */
export type StarterChange = {
	readonly id: string;
	readonly target: ChangeTarget;
	/**
	 * A new factory's team being fitted to its brief: applied as soon as
	 * it is proposed.
	 */
	readonly auto_apply: boolean;
	/** Null when the run could not be queued. */
	readonly run_id: string | null;
	/** What the person asked for, as typed. */
	readonly request: string;
	readonly status: StarterChangeStatus;
	readonly proposal: StarterProposal | null;
	/**
	 * The proposal against the starter as it is now. Empty unless
	 * `proposed`.
	 */
	readonly changes: readonly VersionChange[];
	/**
	 * The starter changed after the proposal was made: applying is
	 * refused, and the person asks again.
	 */
	readonly stale: boolean;
	readonly error: string | null;
	/** The requester's email as it was then. */
	readonly requested_by: string | null;
	readonly created_at: string;
};

/** A starter's latest change by asking, with what its run has said. */
export type StarterChangeState = {
	readonly change: StarterChange | null;
	/** The run's events with data, while it is working; else empty. */
	readonly events: readonly RunEvent[];
};

/** A factory's team against its starter, before copying it back. */
export type StarterCopyPreview = {
	readonly starter_id: string;
	readonly starter_name: string;
	readonly factory_id: string;
	readonly factory_name: string;
	/** From the starter now to the factory's team; empty when the same. */
	readonly changes: readonly VersionChange[];
};

/**
 * A factory that could be saved as a starter: one with no starter of
 * its own, offered while the tenant has no starters.
 */
export type StarterCandidate = {
	readonly id: string;
	readonly name: string;
	readonly description: string;
	/** The lead first, as the factory lists them. */
	readonly members: readonly {
		readonly name: string;
		readonly role: FactoryRole;
	}[];
	/** Requests the factory has finished, over all time. */
	readonly finished: number;
};
