import {
	apply_factory_change,
	queue_change,
	record_change_error,
	type Db,
	type StarterChangeSource,
} from '@werkerai/db';
import {
	factory_fit_request,
	type AuditEventInput,
	type StarterProposal,
} from '@werkerai/domain';
import { plan_factory_change } from '@werkerai/rules';
import { audit, run_entity } from '../audit.ts';
import type { RunScope } from '../scope.ts';

/**
 * A new factory's team fitted to its brief: a change by asking that
 * its creation queues with `factory_fit_request`, applied as soon as
 * it is proposed, as there is nothing yet to compare it against
 * (apps/site/src/content/docs/engineering/factory-rooms.md "Changing the team by asking").
 */

/** The factory and the run, as a fit's audit events name them. */
function entities(
	factory: { id: string; name: string },
	run_id: string | null,
) {
	return [
		{
			type: 'factory',
			id: factory.id,
			label: factory.name,
			role: 'primary',
		} as const,
		...(run_id ? [run_entity(run_id)] : []),
	];
}

/** The fitted team was written to the factory. */
export function team_fitted(
	factory: { id: string; name: string },
	run_id: string,
	proposal: StarterProposal,
): AuditEventInput {
	return {
		action: 'factory.starter_changed',
		source: 'system',
		message:
			`Fitted the team of ${factory.name} to its brief: ${proposal.summary}`.slice(
				0,
				500,
			),
		entities: entities(factory, run_id),
		data: {
			fitted: true,
			members: proposal.content.members.length,
			teams: proposal.content.teams.length,
		},
	};
}

/** The fitted team could not be written; the proposal waits for a person. */
export function team_fit_not_applied(
	factory: { id: string; name: string },
	run_id: string,
	reason: string,
): AuditEventInput {
	return {
		action: 'factory.starter_change_failed',
		source: 'system',
		level: 'warning',
		message: `The team fitted to the brief of ${factory.name} was not applied; it waits to be applied or discarded.`,
		entities: entities(factory, run_id),
		data: { fitted: true, reason: reason.slice(0, 500) },
	};
}

/**
 * Applies the fitted team a run just saved. It never throws: when it
 * cannot be applied, why is kept with the change, which then waits to
 * be applied or discarded on the factory's page.
 */
export async function apply_fitted_team(
	scope: RunScope,
	source: StarterChangeSource,
	settled: StarterProposal,
) {
	const { db, workspace_id, run_id } = scope;
	const factory = source.factory;

	if (!factory) return;

	try {
		await apply_factory_change(
			db,
			workspace_id,
			source.change_id,
			plan_factory_change(factory, settled.content),
			{ source: 'system', reason: factory_fit_request, run_id },
		);
		audit(scope, team_fitted(factory, run_id, settled));
	} catch (cause) {
		const reason =
			cause instanceof Error ? cause.message : String(cause);

		await record_change_error(
			db,
			workspace_id,
			source.change_id,
			`It could not be applied: ${reason}`,
		).catch(() => {});
		audit(scope, team_fit_not_applied(factory, run_id, reason));
	}
}

/**
 * The fit's request, with what the person described: the brief and
 * the factory's description are the planner's words, and can lose how
 * the person split the work (a frontend team, a backend team).
 */
function fit_request(asked: string | undefined) {
	const words = asked?.trim();

	return words
		? `${factory_fit_request}\n\nWhat the person asked for, in their own words: ${words}`
		: factory_fit_request;
}

/** What a new factory's fit is queued with. */
export type TeamFitInput = {
	factory_id: string;
	/** What the person described on /new, in their own words. */
	asked?: string;
	/** The model that writes the team; null when none can. */
	model: { connection_id: string; model_id: string } | null;
	/** Why there is no model, when there is none. */
	error?: string;
	offered_models: readonly string[];
	offered_tools: readonly string[];
};

/**
 * Queues the change that fits a new factory's starting team to its
 * brief. It never throws: a factory is created whether or not its team
 * can be fitted, and a change that could not be queued is recorded as
 * failed with why, for the factory's page.
 */
export async function queue_team_fit(
	db: Db,
	workspace_id: string,
	input: TeamFitInput,
) {
	const queue = (
		model: TeamFitInput['model'],
		error: string | undefined,
	) =>
		queue_change(
			db,
			workspace_id,
			{ kind: 'factory', id: input.factory_id },
			{
				request: fit_request(input.asked),
				model,
				error,
				offered_models: input.offered_models,
				offered_tools: input.offered_tools,
				auto_apply: true,
			},
		);

	try {
		return await queue(input.model, input.error);
	} catch (cause) {
		return queue(
			null,
			cause instanceof Error ? cause.message : String(cause),
		).catch(() => undefined);
	}
}
