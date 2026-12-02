import {
	apply_factory_change,
	apply_starter_proposal,
	discard_change as db_discard_change,
	get_change,
	get_factory,
	get_factory_starter,
	get_latest_change,
	get_planning_model,
	queue_change,
	read_run_events,
	run_events_channel,
	starters_channel,
	type ChangeRow,
	type Db,
} from '@werkerai/db';
import {
	factory_fit_request,
	type ChangeAuthor,
	type ChangeTarget,
	type Factory,
	type FactoryStarterContent,
	type StarterChange,
	type StarterChangeState,
	type WorkspaceModels,
} from '@werkerai/domain';
import {
	diff_starter_content,
	factory_content,
	plan_factory_change,
	starter_problems,
} from '@werkerai/rules';
import { model_connection } from '../connections/connections.ts';
import { starter_offer } from './saved.ts';
import { is_id } from '../ids.ts';
import { wakes } from '../feeds/wakes.ts';

/**
 * Changing a team by asking: a queued run proposes a starter's team or
 * a factory's team after what the person asked for,
 * the page shows it as a diff, and the person applies or discards it.
 * A new factory's team is fitted to its brief the same way, applied as
 * soon as it is proposed (apps/site/src/content/docs/engineering/factory-rooms.md "Changing the team by
 * asking").
 */

/** The longest request to change a team, in characters. */
export const starter_request_limit = 4000;

type Models = () => Promise<WorkspaceModels>;

/**
 * The model and connection a change by asking runs on: the first of
 * the candidates a run can use now. Throws when none can.
 */
export function change_model(
	models: WorkspaceModels['models'],
	candidates: readonly (string | null | undefined)[],
) {
	const tried = new Set(
		candidates.flatMap((model_id) => (model_id ? [model_id] : [])),
	);

	let problem: unknown;

	for (const model_id of tried) {
		try {
			return {
				model_id,
				connection_id: model_connection(models, model_id),
			};
		} catch (cause) {
			problem ??= cause;
		}
	}

	throw (
		problem ??
		new TypeError('No model is offered to make the change.')
	);
}

/**
 * What a change compares with and is applied to: the target's team as
 * it is now, and the factory itself for a factory. Undefined when
 * there is no such target.
 */
async function current(
	db: Db,
	workspace_id: string,
	target: ChangeTarget,
): Promise<
	{ content: FactoryStarterContent; factory?: Factory } | undefined
> {
	if (!is_id(target.id)) return undefined;

	if (target.kind === 'starter') {
		const starter = await get_factory_starter(
			db,
			workspace_id,
			target.id,
		);

		return starter && { content: starter };
	}

	const factory = await get_factory(db, workspace_id, target.id);

	return factory && { content: factory_content(factory), factory };
}

/** A change with what it would change in its target now. */
function state_of(
	row: ChangeRow,
	content: FactoryStarterContent,
): StarterChange {
	const { name: _name, ...change } = row;
	const waiting = row.status === 'proposed' && !!row.proposal;

	return {
		...change,
		changes:
			waiting && row.proposal
				? diff_starter_content(content, row.proposal.content)
				: [],
	};
}

/**
 * Queues the run that proposes a change to a team from what the person
 * asked for, on the workspace's planning model, else the lead's, else the
 * first offered. The models and tools the proposal may use are what the
 * workspace offers now, kept with the change. A proposal still waiting is
 * discarded by the new request. Refused while another change to it is
 * being worked on, and for an empty or too long request. When no model
 * can run it, the change is recorded as failed with why and `run_id` is
 * null. Undefined when there is no such target.
 *
 * `auto_apply`: a new factory's team fitted to its brief, applied as
 * soon as it is proposed.
 */
export async function ask_change(
	db: Db,
	workspace_id: string,
	target: ChangeTarget,
	request: string,
	get_models: Models,
	{
		by,
		auto_apply = false,
	}: { by?: ChangeAuthor; auto_apply?: boolean } = {},
) {
	const asked = request.trim();

	if (!asked) throw new TypeError('Say what to change.');

	if (asked.length > starter_request_limit)
		throw new TypeError(
			`The request is longer than ${starter_request_limit} characters.`,
		);

	const now = await current(db, workspace_id, target);

	if (!now) return undefined;

	const [{ models }, offer, planning] = await Promise.all([
		get_models(),
		starter_offer(db, workspace_id, get_models),
		get_planning_model(db, workspace_id),
	]);

	const { members } = now.content;

	const lead =
		members.find((member) => member.role === 'lead') ?? members[0];

	let model: ReturnType<typeof change_model> | null = null;
	let error: string | undefined;

	try {
		model = change_model(models, [
			planning,
			lead?.model_id,
			...offer.models,
		]);
	} catch (cause) {
		error = cause instanceof Error ? cause.message : String(cause);
	}

	return queue_change(
		db,
		workspace_id,
		target,
		{
			request: asked,
			model,
			error,
			offered_models: offer.models,
			offered_tools: offer.tools,
			auto_apply,
		},
		by,
	);
}

/**
 * Queues the change that fits a just-made factory's team to its brief
 * (`factory_fit_request`), applied as soon as it is proposed: what /new
 * does for a factory made without a starter, for callers that create a
 * factory themselves.
 */
export function fit_factory_team(
	db: Db,
	workspace_id: string,
	factory_id: string,
	get_models: Models,
) {
	return ask_change(
		db,
		workspace_id,
		{ kind: 'factory', id: factory_id },
		factory_fit_request,
		get_models,
		{ auto_apply: true },
	);
}

/**
 * A team's latest change by asking: a waiting proposal with what it
 * would change now, and, while its run works, what the run has said.
 * `change` is null when it was never changed by asking.
 */
export async function read_change(
	db: Db,
	workspace_id: string,
	target: ChangeTarget,
): Promise<StarterChangeState> {
	if (!is_id(target.id)) return { change: null, events: [] };

	const [row, now] = await Promise.all([
		get_latest_change(db, workspace_id, target),
		current(db, workspace_id, target),
	]);

	if (!row || !now) return { change: null, events: [] };

	// Only a change under way has anything to follow.
	const events =
		row.run_id && row.status === 'working'
			? (
					await read_run_events(db, workspace_id, row.run_id, 0)
				).events.filter((event) => event.data !== null)
			: [];

	return { change: state_of(row, now.content), events };
}

/**
 * Follows a team's latest change by asking: read again when a starter,
 * a factory or a change is written, and each time the change's run
 * says something or changes status. Notifications are only wakeups; a
 * value is sent when it differs from the last.
 */
export async function* follow_change(
	db: Db,
	workspace_id: string,
	target: ChangeTarget,
	options: { signal?: AbortSignal; fallback_ms?: number } = {},
) {
	let last: string | undefined;
	// The run being followed; another run's events do not wake the read.
	let run_id: string | null = null;

	const ours = (payload: string | undefined) =>
		payload === undefined || payload === workspace_id;

	const changes = wakes(async (wake) => {
		const offs = await Promise.all([
			db.listen(starters_channel, (payload) => {
				if (ours(payload)) wake();
			}),
			db.listen('factories_changed', (payload) => {
				if (ours(payload)) wake();
			}),
			db.listen(run_events_channel, (payload) => {
				if (payload === undefined || payload === run_id) wake();
			}),
		]);

		return () => {
			for (const off of offs) off();
		};
	}, options);

	for await (const _ of changes) {
		const state = await read_change(db, workspace_id, target);

		run_id = state.change?.run_id ?? null;

		const snapshot = JSON.stringify(state);

		if (snapshot === last) continue;
		last = snapshot;
		yield state;
	}
}

/**
 * Writes a waiting proposal to its team and records the team's next
 * version, with the request as its reason and the run that proposed
 * it. Refused when nothing is waiting, the team changed since it was
 * asked, the proposal is not a team, or, for a factory, its team is
 * working. Undefined when the change is not the workspace's.
 */
export async function apply_change(
	db: Db,
	workspace_id: string,
	change_id: string,
	by?: ChangeAuthor,
) {
	const row = is_id(change_id)
		? await get_change(db, workspace_id, change_id)
		: undefined;

	const now = row && (await current(db, workspace_id, row.target));

	if (!row || !now) return undefined;

	const change = state_of(row, now.content);

	if (change.status !== 'proposed' || !row.proposal)
		throw new TypeError('There is no proposed change to apply.');

	if (change.stale)
		throw new TypeError(
			`${row.name} changed after this was proposed. Ask again.`,
		);

	const { content } = row.proposal;

	const [problem] = starter_problems(content.members, content.teams);

	if (problem) throw new TypeError(problem);

	if (row.target.kind === 'starter')
		await apply_starter_proposal(db, workspace_id, change_id, by);
	else if (now.factory)
		await apply_factory_change(
			db,
			workspace_id,
			change_id,
			plan_factory_change(now.factory, content),
			by,
		);

	return { target: row.target, name: row.name };
}

/**
 * Discards a waiting proposal; nothing is written and no version is
 * recorded. Undefined when the change is not the workspace's or nothing
 * is waiting.
 */
export async function discard_change(
	db: Db,
	workspace_id: string,
	change_id: string,
) {
	const row = is_id(change_id)
		? await db_discard_change(db, workspace_id, change_id)
		: undefined;

	return row && { target: row.target, name: row.name };
}

/**
 * Throws while a new factory's team is being fitted to its brief: a
 * turn queued now would run on the starting team. The database refuses
 * such a turn too; this is the message the person reads.
 */
export async function refuse_during_team_fit(
	db: Db,
	workspace_id: string,
	factory_id: string,
) {
	const change = is_id(factory_id)
		? await get_latest_change(db, workspace_id, {
				kind: 'factory',
				id: factory_id,
			})
		: null;

	if (change?.auto_apply && change.status === 'working')
		throw new TypeError(
			'The team is still being fitted to its brief. Send your message when it is ready.',
		);
}
