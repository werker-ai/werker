import {
	apply_factory_change,
	apply_starter_proposal,
	discard_change as db_discard_change,
	get_change,
	get_factory,
	get_factory_starter,
	get_latest_change,
	get_planning_model,
	list_factory_presets,
	queue_change,
	read_run_events,
	run_events_channel,
	starters_channel,
	take_preset_proposal,
	upsert_factory_preset,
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
	type TenantModels,
} from '@werkerai/domain';
import {
	diff_starter_content,
	factory_content,
	plan_factory_change,
	preset_proposal_problems,
	presets_content,
	settle_preset_proposal,
	starter_problems,
} from '@werkerai/rules';
import { model_connection } from '../connections.ts';
import { starter_offer } from '../factory-starters.ts';
import { is_id } from '../ids.ts';
import { wakes } from '../wakes.ts';

/**
 * Changing a team by asking: a queued run proposes a starter's team, a
 * factory's team or the role presets after what the person asked for,
 * the page shows it as a diff, and the person applies or discards it.
 * A new factory's team is fitted to its brief the same way, applied as
 * soon as it is proposed (docs/factory-rooms.md "Changing the team by
 * asking").
 */

/** The longest request to change a team, in characters. */
export const starter_request_limit = 4000;

type Models = () => Promise<TenantModels>;

/**
 * The model and connection a change by asking runs on: the first of
 * the candidates a run can use now. Throws when none can.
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
 * What a change compares with and is applied to: the target's team as
 * it is now, and the factory itself for a factory. Undefined when
 * there is no such target.
 */
async function current(
	db: Db,
	tenant_id: string,
	target: ChangeTarget,
	get_models: Models,
): Promise<
	{ content: FactoryStarterContent; factory?: Factory } | undefined
> {
	if (target.kind === 'presets') {
		const [presets, offer] = await Promise.all([
			list_factory_presets(db, tenant_id),
			starter_offer(db, tenant_id, get_models),
		]);

		return { content: presets_content(presets, offer) };
	}

	if (!is_id(target.id)) return undefined;

	if (target.kind === 'starter') {
		const starter = await get_factory_starter(
			db,
			tenant_id,
			target.id,
		);

		return starter && { content: starter };
	}

	const factory = await get_factory(db, tenant_id, target.id);

	return factory && { content: factory_content(factory), factory };
}

/** A change with what it would change in its target now. */
function state_of(
	row: ChangeRow,
	content: FactoryStarterContent,
): StarterChange {
	const { name: _name, base, ...change } = row;
	const waiting = row.status === 'proposed' && !!row.proposal;

	return {
		...change,
		// The presets keep what they were when asked instead of a time.
		stale:
			row.stale ||
			(waiting &&
				!!base &&
				diff_starter_content(base, content).length > 0),
		changes:
			waiting && row.proposal
				? diff_starter_content(content, row.proposal.content)
				: [],
	};
}

/**
 * Queues the run that proposes a change to a team from what the person
 * asked for, on the tenant's planning model, else the lead's, else the
 * first offered. The models and tools the proposal may use are what the
 * tenant offers now, kept with the change. A proposal still waiting is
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
	tenant_id: string,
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

	const now = await current(db, tenant_id, target, get_models);

	if (!now) return undefined;

	const [{ models }, offer, planning] = await Promise.all([
		get_models(),
		starter_offer(db, tenant_id, get_models),
		get_planning_model(db, tenant_id),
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
		tenant_id,
		target,
		{
			request: asked,
			model,
			error,
			offered_models: offer.models,
			offered_tools: offer.tools,
			base: target.kind === 'presets' ? now.content : undefined,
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
	tenant_id: string,
	factory_id: string,
	get_models: Models,
) {
	return ask_change(
		db,
		tenant_id,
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
	tenant_id: string,
	target: ChangeTarget,
	get_models: Models,
): Promise<StarterChangeState> {
	if (target.kind !== 'presets' && !is_id(target.id))
		return { change: null, events: [] };

	const [row, now] = await Promise.all([
		get_latest_change(db, tenant_id, target),
		current(db, tenant_id, target, get_models),
	]);

	if (!row || !now) return { change: null, events: [] };

	// Only a change under way has anything to follow.
	const events =
		row.run_id && row.status === 'working'
			? (
					await read_run_events(db, tenant_id, row.run_id, 0)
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
	tenant_id: string,
	target: ChangeTarget,
	get_models: Models,
	options: { signal?: AbortSignal; fallback_ms?: number } = {},
) {
	let last: string | undefined;
	// The run being followed; another run's events do not wake the read.
	let run_id: string | null = null;

	const ours = (payload: string | undefined) =>
		payload === undefined || payload === tenant_id;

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
		const state = await read_change(
			db,
			tenant_id,
			target,
			get_models,
		);

		run_id = state.change?.run_id ?? null;

		const snapshot = JSON.stringify(state);

		if (snapshot === last) continue;
		last = snapshot;
		yield state;
	}
}

/** Writes the presets a proposal changes, each as its next version. */
async function write_presets(
	db: Db,
	tenant_id: string,
	change_id: string,
	content: FactoryStarterContent,
	by?: ChangeAuthor,
) {
	const taken = await take_preset_proposal(db, tenant_id, change_id);

	if (!taken)
		throw new TypeError('There is no proposed change to apply.');

	const settled = settle_preset_proposal(
		content,
		taken.proposal.content,
	);

	// Presets are for the factory lead and a member; a team lead is made
	// from the lead's preset. Models and tools stay as they are.
	for (const [index, member] of settled.members.entries())
		if (
			JSON.stringify(member) !==
			JSON.stringify(content.members[index])
		)
			await upsert_factory_preset(
				db,
				tenant_id,
				member.role === 'member' ? 'member' : 'lead',
				member,
				{
					source: by?.source ?? 'system',
					actor_user_id: by?.actor_user_id ?? null,
					actor_label: by?.actor_label ?? null,
					reason: taken.request,
					run_id: taken.run_id,
				},
			);
}

/**
 * Writes a waiting proposal to its team and records the team's next
 * version, with the request as its reason and the run that proposed
 * it. Refused when nothing is waiting, the team changed since it was
 * asked, the proposal is not a team, or, for a factory, its team is
 * working. Undefined when the change is not the tenant's.
 */
export async function apply_change(
	db: Db,
	tenant_id: string,
	change_id: string,
	get_models: Models,
	by?: ChangeAuthor,
) {
	const row = is_id(change_id)
		? await get_change(db, tenant_id, change_id)
		: undefined;

	const now =
		row && (await current(db, tenant_id, row.target, get_models));

	if (!row || !now) return undefined;

	const change = state_of(row, now.content);

	if (change.status !== 'proposed' || !row.proposal)
		throw new TypeError('There is no proposed change to apply.');

	if (change.stale)
		throw new TypeError(
			`${row.name} changed after this was proposed. Ask again.`,
		);

	const { content } = row.proposal;

	const [problem] =
		row.target.kind === 'presets'
			? preset_proposal_problems(content)
			: starter_problems(content.members, content.teams);

	if (problem) throw new TypeError(problem);

	if (row.target.kind === 'starter')
		await apply_starter_proposal(db, tenant_id, change_id, by);
	else if (now.factory)
		await apply_factory_change(
			db,
			tenant_id,
			change_id,
			plan_factory_change(now.factory, content),
			by,
		);
	else await write_presets(db, tenant_id, change_id, now.content, by);

	return { target: row.target, name: row.name };
}

/**
 * Discards a waiting proposal; nothing is written and no version is
 * recorded. Undefined when the change is not the tenant's or nothing
 * is waiting.
 */
export async function discard_change(
	db: Db,
	tenant_id: string,
	change_id: string,
) {
	const row = is_id(change_id)
		? await db_discard_change(db, tenant_id, change_id)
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
	tenant_id: string,
	factory_id: string,
) {
	const change = is_id(factory_id)
		? await get_latest_change(db, tenant_id, {
				kind: 'factory',
				id: factory_id,
			})
		: null;

	if (change?.auto_apply && change.status === 'working')
		throw new TypeError(
			'The team is still being fitted to its brief. Send your message when it is ready.',
		);
}
