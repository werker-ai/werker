import {
	archive_factory_thread as db_archive_factory_thread,
	get_factory as db_get_factory,
	list_factory_threads as db_list_factory_threads,
	enqueue_factory_message,
	factory_thread_origin,
	insert_factory_thread,
	list_factory_messages,
	list_factory_thread_participants,
	list_factory_turns,
	read_room_cost,
	stop_room,
	tenant_runs_channel,
	type Db,
} from '@werkerai/db';
import {
	list_tenant_models,
	model_connection,
	usable_run_model,
} from './connections.ts';
import { refuse_during_team_setup } from './factory-team.ts';
import { is_id } from './ids.ts';
import { wakes } from './wakes.ts';

export function create_factory_thread(
	db: Db,
	tenant_id: string,
	factory_id: string,
	input: { subject: string },
) {
	const subject = input.subject.trim();

	if (!subject) throw new TypeError('A thread needs a subject.');

	return is_id(factory_id)
		? insert_factory_thread(db, tenant_id, factory_id, subject)
		: Promise.resolve(undefined);
}

export function archive_factory_thread(
	db: Db,
	tenant_id: string,
	factory_id: string,
	thread_id: string,
) {
	return is_id(factory_id) && is_id(thread_id)
		? db_archive_factory_thread(db, tenant_id, factory_id, thread_id)
		: Promise.resolve(false);
}

/**
 * Stops the team's work in a room: every turn of it that is queued,
 * running or waiting, with what those set off in rooms they opened,
 * and no follow-up turn. Returns the turns stopped; undefined when
 * the factory has no such room.
 */
export function stop_factory_room(
	db: Db,
	tenant_id: string,
	factory_id: string,
	thread_id: string,
) {
	return is_id(factory_id) && is_id(thread_id)
		? stop_room(db, tenant_id, factory_id, thread_id)
		: Promise.resolve(undefined);
}

/** A room: its thread, who is in it, its messages and the turns taken. */
export async function get_factory_thread(
	db: Db,
	tenant_id: string,
	factory_id: string,
	thread_id: string,
) {
	if (!is_id(factory_id) || !is_id(thread_id)) return undefined;

	const thread = (
		await db_list_factory_threads(db, tenant_id, factory_id)
	).find((item) => item.id === thread_id);

	if (!thread) return undefined;

	const [participants, messages, turns, opened_from, cost] =
		await Promise.all([
			list_factory_thread_participants(
				db,
				tenant_id,
				factory_id,
				thread_id,
			),
			list_factory_messages(db, tenant_id, factory_id, thread_id),
			list_factory_turns(db, tenant_id, factory_id, thread_id),
			factory_thread_origin(db, tenant_id, factory_id, thread_id),
			read_room_cost(db, tenant_id, thread_id),
		]);

	return { thread, participants, messages, turns, opened_from, cost };
}

/**
 * Follow committed product messages, and the turns' runs as they start
 * and end (any run of the tenant wakes it); notifications are only
 * wakeups.
 */
export async function* follow_factory_thread(
	db: Db,
	tenant_id: string,
	factory_id: string,
	thread_id: string,
	options: { signal?: AbortSignal; fallback_ms?: number } = {},
) {
	let last: string | undefined;
	let emitted = false;

	const changes = wakes(
		(wake) =>
			Promise.all([
				db.listen('factory_messages_changed', (payload) => {
					if (payload === undefined || payload === thread_id) wake();
				}),
				db.listen(tenant_runs_channel, (payload) => {
					if (payload === undefined || payload === tenant_id) wake();
				}),
			]).then((stops) => () => {
				for (const stop of stops) stop();
			}),
		options,
	);

	for await (const _ of changes) {
		const thread = await get_factory_thread(
			db,
			tenant_id,
			factory_id,
			thread_id,
		);

		const snapshot = JSON.stringify(thread);

		if (emitted && snapshot === last) continue;
		last = snapshot;
		emitted = true;
		yield thread;
	}
}

/**
 * Posts the user's message to a room. Every member it addresses is
 * given a turn; nobody else is.
 */
export async function send_factory_message(
	db: Db,
	tenant_id: string,
	factory_id: string,
	thread_id: string,
	input: {
		content: string;
		recipient_agent_ids: readonly string[];
		idempotency_key: string;
	},
) {
	const content = input.content.trim();
	const idempotency_key = input.idempotency_key.trim();
	const recipient_ids = [...new Set(input.recipient_agent_ids)];

	if (
		!is_id(factory_id) ||
		!is_id(thread_id) ||
		!recipient_ids.length ||
		!recipient_ids.every(is_id) ||
		!content ||
		!idempotency_key ||
		idempotency_key.length > 200
	)
		throw new TypeError(
			'A message needs a thread, at least one recipient, content and an idempotency key.',
		);

	await refuse_during_team_setup(db, tenant_id, factory_id);

	const factory = await db_get_factory(db, tenant_id, factory_id);

	const members = recipient_ids.map((agent_id) => {
		const member = factory?.members.find(
			(item) => item.agent_id === agent_id,
		);

		if (!member) throw new TypeError('No such factory member.');

		return member;
	});

	const { models } = await list_tenant_models(db, tenant_id);

	const recipients = members.map(({ agent_id, model_id }) => ({
		agent_id,
		model_id,
		connection_id: model_connection(models, model_id),
	}));

	// The others already in the room read the message. One whose model
	// is unavailable is left out rather than failing the send.
	const listeners = [];

	if (factory?.listen) {
		const present = await list_factory_thread_participants(
			db,
			tenant_id,
			factory_id,
			thread_id,
		);

		for (const member of factory.members) {
			if (
				!present.includes(member.agent_id) ||
				recipient_ids.includes(member.agent_id)
			)
				continue;

			const connection_id = models.find(
				(model) =>
					model.id === member.model_id && usable_run_model(model),
			)?.connection_id;

			if (connection_id)
				listeners.push({
					agent_id: member.agent_id,
					model_id: member.model_id,
					connection_id,
				});
		}
	}

	return enqueue_factory_message(
		db,
		tenant_id,
		factory_id,
		thread_id,
		{ content, idempotency_key, recipients, listeners },
	);
}

/** Follow a factory's rooms; notifications are only wakeups. */
export async function* follow_factory_threads(
	db: Db,
	tenant_id: string,
	factory_id: string,
	options: { signal?: AbortSignal; fallback_ms?: number } = {},
) {
	let last: string | undefined;

	const changes = wakes(
		(wake) =>
			db.listen('factory_threads_changed', (payload) => {
				if (payload === undefined || payload === factory_id) wake();
			}),
		options,
	);

	for await (const _ of changes) {
		const threads = await list_factory_threads(
			db,
			tenant_id,
			factory_id,
		);

		const snapshot = JSON.stringify(threads);

		if (snapshot === last) continue;
		last = snapshot;
		yield threads;
	}
}

export function list_factory_threads(
	db: Db,
	tenant_id: string,
	factory_id: string,
) {
	return is_id(factory_id)
		? db_list_factory_threads(db, tenant_id, factory_id)
		: Promise.resolve([]);
}
