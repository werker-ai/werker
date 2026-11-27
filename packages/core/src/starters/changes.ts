import {
	apply_starter_proposal,
	discard_starter_proposal,
	get_factory_starter,
	get_latest_starter_change,
	get_planning_model,
	get_starter_change,
	queue_starter_change,
	read_run_events,
	record_starter_change_failure,
	run_events_channel,
	starters_channel,
	type Db,
} from '@werkerai/db';
import type {
	ChangeAuthor,
	StarterChangeState,
	TenantModels,
} from '@werkerai/domain';
import {
	diff_starter_content,
	starter_problems,
} from '@werkerai/rules';
import { model_connection } from '../connections.ts';
import { starter_offer } from '../factory-starters.ts';
import { is_id } from '../ids.ts';
import { wakes } from '../wakes.ts';

/** The longest request to change a starter, in characters. */
export const starter_request_limit = 4000;

/**
 * The model and connection a change by asking runs on: the tenant's
 * planning model, else the starter's lead's model, else the first the
 * tenant offers; the first a run can use now. Throws when none can.
 */
export function change_model(
	models: TenantModels['models'],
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
 * Queues the run that proposes a change to a starter from what the
 * person asked for. The models and tools the proposal may use are what
 * the tenant offers now, kept with the change. A proposal still
 * waiting is discarded by the new request. Refused while another
 * change to the starter is being worked on, and for an empty or too
 * long request.
 *
 * When no model can run it, the change is recorded as failed with why
 * and `run_id` is null. Undefined when there is no such starter.
 */
export async function ask_starter_change(
	db: Db,
	tenant_id: string,
	starter_id: string,
	request: string,
	get_models: () => Promise<TenantModels>,
	by?: ChangeAuthor,
) {
	const asked = request.trim();

	if (!asked) throw new TypeError('Say what to change.');

	if (asked.length > starter_request_limit)
		throw new TypeError(
			`The request is longer than ${starter_request_limit} characters.`,
		);

	const starter = is_id(starter_id)
		? await get_factory_starter(db, tenant_id, starter_id)
		: undefined;

	if (!starter) return undefined;

	const [{ models }, offer, planning] = await Promise.all([
		get_models(),
		starter_offer(db, tenant_id, get_models),
		get_planning_model(db, tenant_id),
	]);

	const lead = starter.members.find(
		(member) => member.role === 'lead',
	);

	let model: ReturnType<typeof change_model>;

	try {
		model = change_model(models, [
			planning,
			lead?.model_id,
			...offer.models,
		]);
	} catch (cause) {
		const failed = await record_starter_change_failure(
			db,
			tenant_id,
			{
				starter_id,
				request: asked,
				error: cause instanceof Error ? cause.message : String(cause),
			},
			by,
		);

		return failed && { ...failed, run_id: null };
	}

	return queue_starter_change(
		db,
		tenant_id,
		{
			starter_id,
			request: asked,
			...model,
			offered_models: offer.models,
			offered_tools: offer.tools,
		},
		by,
	);
}

/**
 * A starter's latest change by asking: a waiting proposal with what it
 * would change in the starter now, and, while its run works, what the
 * run has said. `change` is null when the starter was never changed by
 * asking.
 */
export async function read_starter_change(
	db: Db,
	tenant_id: string,
	starter_id: string,
): Promise<StarterChangeState> {
	if (!is_id(starter_id)) return { change: null, events: [] };

	const [row, starter] = await Promise.all([
		get_latest_starter_change(db, tenant_id, starter_id),
		get_factory_starter(db, tenant_id, starter_id),
	]);

	if (!row || !starter) return { change: null, events: [] };

	const changes =
		row.status === 'proposed' && row.proposal
			? diff_starter_content(starter, row.proposal.content)
			: [];

	// Only a change under way has anything to follow.
	const events =
		row.run_id && row.status === 'working'
			? (
					await read_run_events(db, tenant_id, row.run_id, 0)
				).events.filter((event) => event.data !== null)
			: [];

	return { change: { ...row, changes }, events };
}

/**
 * Follows a starter's latest change by asking: read again when a
 * starter or a change to one is written, and each time the change's
 * run says something or changes status. Notifications are only
 * wakeups; a value is sent when it differs from the last.
 */
export async function* follow_starter_change(
	db: Db,
	tenant_id: string,
	starter_id: string,
	options: { signal?: AbortSignal; fallback_ms?: number } = {},
) {
	let last: string | undefined;
	// The run being followed; another run's events do not wake the read.
	let run_id: string | null = null;

	const changes = wakes(async (wake) => {
		const off_starters = await db.listen(
			starters_channel,
			(payload) => {
				if (payload === undefined || payload === tenant_id) wake();
			},
		);

		const off_events = await db.listen(
			run_events_channel,
			(payload) => {
				if (payload === undefined || payload === run_id) wake();
			},
		);

		return () => {
			off_starters();
			off_events();
		};
	}, options);

	for await (const _ of changes) {
		const state = await read_starter_change(
			db,
			tenant_id,
			starter_id,
		);

		run_id = state.change?.run_id ?? null;

		const snapshot = JSON.stringify(state);

		if (snapshot === last) continue;
		last = snapshot;
		yield state;
	}
}

/**
 * Writes a waiting proposal to its starter and records the starter's
 * next version, with the request as its reason and the run that
 * proposed it. Refused when nothing is waiting, the starter changed
 * since it was asked, or the proposal is not a team. Undefined when
 * the change is not the tenant's.
 */
export async function apply_starter_change(
	db: Db,
	tenant_id: string,
	change_id: string,
	by?: ChangeAuthor,
) {
	const change = is_id(change_id)
		? await get_starter_change(db, tenant_id, change_id)
		: undefined;

	if (!change) return undefined;

	const [problem] = change.proposal
		? starter_problems(
				change.proposal.content.members,
				change.proposal.content.teams,
			)
		: [];

	if (problem) throw new TypeError(problem);

	return apply_starter_proposal(db, tenant_id, change_id, by);
}

/**
 * Discards a waiting proposal; the starter is not changed and no
 * version is recorded. Undefined when the change is not the tenant's
 * or nothing is waiting.
 */
export function discard_starter_change(
	db: Db,
	tenant_id: string,
	change_id: string,
) {
	return is_id(change_id)
		? discard_starter_proposal(db, tenant_id, change_id)
		: Promise.resolve(undefined);
}
