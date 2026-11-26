import {
	get_factory as db_get_factory,
	get_team_setup as db_get_team_setup,
	queue_team_setup,
	read_run_events,
	record_team_setup_failure,
	run_events_channel,
	type Db,
} from '@werkerai/db';
import type { ChangeAuthor } from '@werkerai/domain';
import { record_system_action } from './audit.ts';
import { run_model_connection } from './connections.ts';
import { is_id } from './ids.ts';
import { wakes } from './wakes.ts';

/** The longest brief a team is set up from, in characters. */
const brief_limit = 4000;

/**
 * Queues the run that writes a factory's team from its brief: the
 * lead's model reads it and rewrites every member's name,
 * responsibilities and instructions. `brief`, when given, replaces the
 * factory's description first.
 *
 * Nothing when there is no such factory. A setup already under way is
 * returned as it is. Refused while the team is working, without a
 * brief, or when the lead's model cannot be used.
 */
export async function set_up_team(
	db: Db,
	tenant_id: string,
	factory_id: string,
	input: { brief?: string | undefined } = {},
	by?: ChangeAuthor,
) {
	const factory = is_id(factory_id)
		? await db_get_factory(db, tenant_id, factory_id)
		: undefined;

	if (!factory) return undefined;

	const lead = factory.members.find(
		(member) => member.role === 'lead',
	);

	if (!lead) throw new TypeError('A team needs a lead to be set up.');

	const brief = input.brief?.trim();

	if (brief !== undefined && brief.length > brief_limit)
		throw new TypeError(
			`The brief is longer than ${brief_limit} characters.`,
		);

	const queued = await queue_team_setup(
		db,
		tenant_id,
		{
			factory_id,
			connection_id: await run_model_connection(
				db,
				tenant_id,
				lead.model_id,
			),
			model_id: lead.model_id,
			brief,
		},
		by,
	);

	return queued && { ...queued, factory_name: factory.name };
}

/**
 * Starts the setup of a factory that was just created. It never
 * throws: a factory is created whether or not its team can be set up.
 * A setup that could not be queued is recorded, so the factory's page
 * says why and offers to try again.
 */
export async function start_team_setup(
	db: Db,
	tenant_id: string,
	factory_id: string,
) {
	let queued;

	try {
		queued = await set_up_team(db, tenant_id, factory_id);
	} catch (cause) {
		await record_team_setup_failure(
			db,
			tenant_id,
			factory_id,
			cause instanceof Error ? cause.message : String(cause),
		).catch(() => {});

		return;
	}

	if (!queued?.queued) return;

	try {
		await record_system_action(db, tenant_id, {
			action: 'factory.team_setup_queued',
			message: `Started setting up the team of ${queued.factory_name} from its brief.`,
			entities: [
				{
					type: 'factory',
					id: factory_id,
					label: queued.factory_name,
					role: 'primary',
				},
				{
					type: 'run',
					id: queued.run_id,
					label: queued.run_id.slice(0, 8),
				},
			],
			data: { from: 'creation' },
		});
	} catch (cause) {
		console.error(
			`factory ${factory_id}: team setup ${queued.run_id} queued, audit write failed`,
			cause,
		);
	}
}

/** A factory's latest team setup and how it stands; null when it has none. */
export function get_team_setup(
	db: Db,
	tenant_id: string,
	factory_id: string,
) {
	return is_id(factory_id)
		? db_get_team_setup(db, tenant_id, factory_id)
		: Promise.resolve(null);
}

/**
 * Throws while a factory's team is being written: a turn queued now
 * would run on the members as they were. The database refuses such a
 * turn too; this is the message the person reads.
 */
export async function refuse_during_team_setup(
	db: Db,
	tenant_id: string,
	factory_id: string,
) {
	const setup = await get_team_setup(db, tenant_id, factory_id);

	if (setup?.status === 'working')
		throw new TypeError(
			'The team is still being set up. Send your message when it is ready.',
		);
}

/** A factory's team setup with what its generator has said so far. */
export async function read_team_setup(
	db: Db,
	tenant_id: string,
	factory_id: string,
) {
	const setup = await get_team_setup(db, tenant_id, factory_id);

	// Only a setup under way has anything to follow.
	const events =
		setup?.run_id && setup.status === 'working'
			? (
					await read_run_events(db, tenant_id, setup.run_id, 0)
				).events.filter((event) => event.data !== null)
			: [];

	return { setup, events };
}

/**
 * Follows a factory's team setup: read again when a setup starts or is
 * applied, and each time its run says something or changes status.
 * Notifications are only wakeups; a value is sent when it differs from
 * the last.
 */
export async function* follow_team_setup(
	db: Db,
	tenant_id: string,
	factory_id: string,
	options: { signal?: AbortSignal; fallback_ms?: number } = {},
) {
	let last: string | undefined;
	// The run being followed; another run's events do not wake the read.
	let run_id: string | null = null;

	const changes = wakes(async (wake) => {
		const off_factories = await db.listen(
			'factories_changed',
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
			off_factories();
			off_events();
		};
	}, options);

	for await (const _ of changes) {
		const state = await read_team_setup(db, tenant_id, factory_id);

		run_id = state.setup?.run_id ?? null;

		const snapshot = JSON.stringify(state);

		if (snapshot === last) continue;
		last = snapshot;
		yield state;
	}
}
