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
	workspace_runs_channel,
	type Db,
} from '@werkerai/db';
import type { Factory, WorkspaceModels } from '@werkerai/domain';
import {
	list_workspace_models,
	model_connection,
	usable_run_model,
} from '../connections/connections.ts';
import { is_id } from '../ids.ts';
import { refuse_during_team_fit } from '../starters/changes.ts';
import {
	message_listeners,
	message_recipients,
	room_team_problem,
} from '../teams/routing.ts';
import { wakes } from '../feeds/wakes.ts';

/**
 * Opens a room in a factory. `team_id` is the team it belongs to:
 * absent for the first team, null for the leads' room (only with two
 * or more teams), else one of the factory's teams. Undefined when there
 * is no such factory.
 */
export function create_factory_thread(
	db: Db,
	workspace_id: string,
	factory_id: string,
	input: { subject: string; team_id?: string | null | undefined },
) {
	const subject = input.subject.trim();

	if (!subject) throw new TypeError('A thread needs a subject.');

	if (!is_id(factory_id)) return Promise.resolve(undefined);

	if (input.team_id === undefined)
		return insert_factory_thread(
			db,
			workspace_id,
			factory_id,
			subject,
		);

	return insert_team_thread(
		db,
		workspace_id,
		factory_id,
		subject,
		input.team_id,
	);
}

/** Opens a room in one team, or the leads' room, once that is allowed. */
async function insert_team_thread(
	db: Db,
	workspace_id: string,
	factory_id: string,
	subject: string,
	team_id: string | null,
) {
	const factory = await db_get_factory(db, workspace_id, factory_id);

	if (!factory) return undefined;

	const problem = room_team_problem(factory, team_id);

	if (problem) throw new TypeError(problem);

	return insert_factory_thread(
		db,
		workspace_id,
		factory_id,
		subject,
		team_id,
	);
}

export function archive_factory_thread(
	db: Db,
	workspace_id: string,
	factory_id: string,
	thread_id: string,
) {
	return is_id(factory_id) && is_id(thread_id)
		? db_archive_factory_thread(
				db,
				workspace_id,
				factory_id,
				thread_id,
			)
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
	workspace_id: string,
	factory_id: string,
	thread_id: string,
) {
	return is_id(factory_id) && is_id(thread_id)
		? stop_room(db, workspace_id, factory_id, thread_id)
		: Promise.resolve(undefined);
}

/** A room: its thread, who is in it, its messages and the turns taken. */
export async function get_factory_thread(
	db: Db,
	workspace_id: string,
	factory_id: string,
	thread_id: string,
) {
	if (!is_id(factory_id) || !is_id(thread_id)) return undefined;

	const thread = (
		await db_list_factory_threads(db, workspace_id, factory_id)
	).find((item) => item.id === thread_id);

	if (!thread) return undefined;

	const [participants, messages, turns, opened_from, cost] =
		await Promise.all([
			list_factory_thread_participants(
				db,
				workspace_id,
				factory_id,
				thread_id,
			),
			list_factory_messages(db, workspace_id, factory_id, thread_id),
			list_factory_turns(db, workspace_id, factory_id, thread_id),
			factory_thread_origin(db, workspace_id, factory_id, thread_id),
			read_room_cost(db, workspace_id, thread_id),
		]);

	return { thread, participants, messages, turns, opened_from, cost };
}

/**
 * Follow committed product messages, and the turns' runs as they start
 * and end (any run of the workspace wakes it); notifications are only
 * wakeups.
 */
export async function* follow_factory_thread(
	db: Db,
	workspace_id: string,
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
				db.listen(workspace_runs_channel, (payload) => {
					if (payload === undefined || payload === workspace_id)
						wake();
				}),
			]).then((stops) => () => {
				for (const stop of stops) stop();
			}),
		options,
	);

	for await (const _ of changes) {
		const thread = await get_factory_thread(
			db,
			workspace_id,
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
 * Who reads a message in a room without being addressed: the others
 * there who read along (`message_listeners`). One whose model is
 * unavailable is left out rather than failing the send.
 */
async function room_listeners(
	db: Db,
	workspace_id: string,
	factory: Factory,
	thread_id: string,
	room: {
		room_team_id: string | null;
		addressed: readonly string[];
		models: WorkspaceModels['models'];
	},
) {
	const present = await list_factory_thread_participants(
		db,
		workspace_id,
		factory.id,
		thread_id,
	);

	const reading = message_listeners(
		factory,
		room.room_team_id,
		present,
		room.addressed,
	);

	return factory.members.flatMap((member) => {
		const connection_id = room.models.find(
			(model) =>
				model.id === member.model_id && usable_run_model(model),
		)?.connection_id;

		return reading.includes(member.agent_id) && connection_id
			? [
					{
						agent_id: member.agent_id,
						model_id: member.model_id,
						connection_id,
					},
				]
			: [];
	});
}

/**
 * Posts the user's message to a room. Every member it addresses, picked
 * or by `@` in the content as the room understands it, is given a turn;
 * nobody else is. The user may address anyone. With listening on, the
 * others in the room who read along there (`room_readers`) read it: a
 * message in one team's room never wakes another team.
 */
export async function send_factory_message(
	db: Db,
	workspace_id: string,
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

	await refuse_during_team_fit(db, workspace_id, factory_id);

	const [factory, threads] = await Promise.all([
		db_get_factory(db, workspace_id, factory_id),
		db_list_factory_threads(db, workspace_id, factory_id),
	]);

	const room_team_id =
		threads.find((thread) => thread.id === thread_id)?.team_id ??
		null;

	const addressed = factory
		? message_recipients(
				factory,
				room_team_id,
				content,
				recipient_ids,
			)
		: recipient_ids;

	const members = addressed.map((agent_id) => {
		const member = factory?.members.find(
			(item) => item.agent_id === agent_id,
		);

		if (!member) throw new TypeError('No such factory member.');

		return member;
	});

	const { models } = await list_workspace_models(db, workspace_id);

	const recipients = members.map(({ agent_id, model_id }) => ({
		agent_id,
		model_id,
		connection_id: model_connection(models, model_id),
	}));

	const listeners = factory?.listen
		? await room_listeners(db, workspace_id, factory, thread_id, {
				room_team_id,
				addressed,
				models,
			})
		: [];

	return enqueue_factory_message(
		db,
		workspace_id,
		factory_id,
		thread_id,
		{ content, idempotency_key, recipients, listeners },
	);
}

/** Follow a factory's rooms; notifications are only wakeups. */
export async function* follow_factory_threads(
	db: Db,
	workspace_id: string,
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
			workspace_id,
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
	workspace_id: string,
	factory_id: string,
) {
	return is_id(factory_id)
		? db_list_factory_threads(db, workspace_id, factory_id)
		: Promise.resolve([]);
}
