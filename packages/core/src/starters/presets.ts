import {
	decide_preset_change,
	get_latest_preset_change,
	get_planning_model,
	get_preset_change,
	list_factory_presets,
	queue_preset_change,
	read_run_events,
	run_events_channel,
	starters_channel,
	upsert_factory_preset,
	type Db,
	type PresetChangeRow,
} from '@werkerai/db';
import type {
	ChangeAuthor,
	FactoryStarterContent,
	StarterChangeState,
	TenantModels,
} from '@werkerai/domain';
import {
	diff_starter_content,
	preset_proposal_problems,
	presets_content,
	settle_preset_proposal,
} from '@werkerai/rules';
import { starter_offer } from '../factory-starters.ts';
import { is_id } from '../ids.ts';
import { wakes } from '../wakes.ts';
import { change_model, starter_request_limit } from './changes.ts';

/**
 * Changing the tenant's role presets by asking, as a starter is
 * changed: the planning model proposes new names, instructions and
 * responsibilities in a queued run, the page shows them as a diff,
 * and the person applies or discards them (docs/ui.md "Role presets").
 */

/** The presets now as a team of two, with their defaults resolved. */
async function current_presets(
	db: Db,
	tenant_id: string,
	get_models: () => Promise<TenantModels>,
) {
	const [presets, offer] = await Promise.all([
		list_factory_presets(db, tenant_id),
		starter_offer(db, tenant_id, get_models),
	]);

	return { content: presets_content(presets, offer), offer };
}

/**
 * Queues the run that proposes a change to the role presets. A
 * proposal still waiting is discarded by the new request. Refused
 * while another is worked on, and for an empty or too long request.
 * When no model can run it, the change is recorded as failed with why
 * and `run_id` is null.
 */
export async function ask_preset_change(
	db: Db,
	tenant_id: string,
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

	const [{ models }, { content, offer }, planning] =
		await Promise.all([
			get_models(),
			current_presets(db, tenant_id, get_models),
			get_planning_model(db, tenant_id),
		]);

	let model: ReturnType<typeof change_model> | null = null;
	let error: string | undefined;

	try {
		model = change_model(models, [
			planning,
			content.members[0]?.model_id,
			...offer.models,
		]);
	} catch (cause) {
		error = cause instanceof Error ? cause.message : String(cause);
	}

	return queue_preset_change(
		db,
		tenant_id,
		{
			request: asked,
			base: content,
			model,
			error,
			offered_models: offer.models,
			offered_tools: offer.tools,
		},
		by,
	);
}

/** A presets change with its diff against the presets now. */
function state_of(
	row: PresetChangeRow,
	current: FactoryStarterContent,
) {
	const waiting = row.status === 'proposed' && !!row.proposal;

	// Stale: the presets were edited after the request was made.
	const stale =
		waiting && diff_starter_content(row.base, current).length > 0;

	const { base: _base, ...change } = row;

	return {
		...change,
		stale,
		changes:
			waiting && row.proposal
				? diff_starter_content(current, row.proposal.content)
				: [],
	};
}

/**
 * The tenant's latest change to the presets by asking: a waiting
 * proposal with what it would change, and, while its run works, what
 * the run has said. `change` is null when there was never one.
 */
export async function read_preset_change(
	db: Db,
	tenant_id: string,
	get_models: () => Promise<TenantModels>,
): Promise<StarterChangeState> {
	const [row, { content }] = await Promise.all([
		get_latest_preset_change(db, tenant_id),
		current_presets(db, tenant_id, get_models),
	]);

	if (!row) return { change: null, events: [] };

	const events =
		row.run_id && row.status === 'working'
			? (
					await read_run_events(db, tenant_id, row.run_id, 0)
				).events.filter((event) => event.data !== null)
			: [];

	return { change: state_of(row, content), events };
}

/**
 * Follows the latest presets change: read again when a change is
 * written and each time its run says something or changes status.
 */
export async function* follow_preset_change(
	db: Db,
	tenant_id: string,
	get_models: () => Promise<TenantModels>,
	options: { signal?: AbortSignal; fallback_ms?: number } = {},
) {
	let last: string | undefined;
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
		const state = await read_preset_change(db, tenant_id, get_models);

		run_id = state.change?.run_id ?? null;

		const snapshot = JSON.stringify(state);

		if (snapshot === last) continue;
		last = snapshot;
		yield state;
	}
}

/**
 * Writes a waiting proposal to the presets that it changes, each as
 * the preset's next version with the request as the reason and the
 * run that proposed it. Models and tools stay as they are. Refused
 * when nothing is waiting or the presets changed since it was asked.
 * Undefined when the change is not the tenant's.
 */
export async function apply_preset_change(
	db: Db,
	tenant_id: string,
	change_id: string,
	get_models: () => Promise<TenantModels>,
	by?: ChangeAuthor,
) {
	const row = is_id(change_id)
		? await get_preset_change(db, tenant_id, change_id)
		: undefined;

	if (!row) return undefined;

	const { content } = await current_presets(
		db,
		tenant_id,
		get_models,
	);

	const state = state_of(row, content);

	if (state.status !== 'proposed' || !row.proposal)
		throw new TypeError('There is no proposed change to apply.');

	if (state.stale)
		throw new TypeError(
			'The presets changed after this was proposed. Ask again.',
		);

	const [problem] = preset_proposal_problems(row.proposal.content);

	if (problem) throw new TypeError(problem);

	const decided = await decide_preset_change(
		db,
		tenant_id,
		change_id,
		'applied',
	);

	if (!decided)
		throw new TypeError('There is no proposed change to apply.');

	const settled = settle_preset_proposal(
		content,
		decided.proposal.content,
	);

	const changed = settled.members.filter(
		(member, index) =>
			JSON.stringify(member) !==
			JSON.stringify(content.members[index]),
	);

	// Presets are for the factory lead and a member; a team lead is made
	// from the lead's preset.
	const role_of = (member: (typeof changed)[number]) =>
		member.role === 'member' ? 'member' : 'lead';

	for (const member of changed)
		await upsert_factory_preset(
			db,
			tenant_id,
			role_of(member),
			member,
			{
				source: by?.source ?? 'system',
				actor_user_id: by?.actor_user_id ?? null,
				actor_label: by?.actor_label ?? null,
				reason: decided.request,
				run_id: decided.run_id,
			},
		);

	return { roles: changed.map(role_of) };
}

/** Discards a waiting presets proposal; nothing is written. */
export async function discard_preset_change(
	db: Db,
	tenant_id: string,
	change_id: string,
) {
	const decided = is_id(change_id)
		? await decide_preset_change(
				db,
				tenant_id,
				change_id,
				'discarded',
			)
		: undefined;

	return !!decided;
}
