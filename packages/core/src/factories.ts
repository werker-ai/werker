import {
	archive_factory_thread as db_archive_factory_thread,
	get_factory as db_get_factory,
	list_factories as db_list_factories,
	list_factory_threads as db_list_factory_threads,
	update_factory_member as db_update_factory_member,
	delete_factory_preset,
	enqueue_factory_message,
	factory_thread_origin,
	insert_factory,
	insert_factory_thread,
	list_factory_messages,
	list_factory_presets,
	list_factory_thread_participants,
	list_factory_turns,
	update_factory_settings,
	upsert_factory_preset,
	type Db,
} from '@werkerai/db';
import {
	factory_preset,
	type FactoryInput,
	type FactoryPreset,
} from '@werkerai/domain';
import * as v from 'valibot';
import { run_model_connection } from './connections.ts';
import { is_id } from './ids.ts';
import { wakes } from './wakes.ts';

export async function create_factory(
	db: Db,
	tenant_id: string,
	input: FactoryInput,
) {
	const name = input.name.trim();

	if (!name) throw new TypeError('A factory needs a name.');

	if (
		input.members.filter((member) => member.role === 'lead')
			.length !== 1 ||
		input.members.length < 2
	)
		throw new TypeError(
			'A factory needs one lead and at least one member.',
		);

	for (const member of input.members) {
		const preset = factory_preset(member.agent_id);

		if (
			(!is_id(member.agent_id) && !preset) ||
			(preset && preset.role !== member.role) ||
			!member.model_id.trim() ||
			!member.responsibilities.trim() ||
			!['lead', 'member'].includes(member.role)
		)
			throw new TypeError(
				'Each member needs a template, role, model and responsibilities.',
			);

		if (
			!v.safeParse(
				v.optional(v.array(v.picklist(['shell', 'classify']))),
				member.allowed_tools,
			).success
		)
			throw new TypeError('Allowed tools must be tool names.');

		await run_model_connection(db, tenant_id, member.model_id.trim());
	}

	return insert_factory(db, tenant_id, {
		name,
		description: input.description.trim(),
		members: input.members.map((member) => ({
			...member,
			allowed_tools: [...new Set(member.allowed_tools ?? [])],
			model_id: member.model_id.trim(),
			responsibilities: member.responsibilities.trim(),
		})),
	});
}

export async function update_factory_member(
	db: Db,
	tenant_id: string,
	factory_id: string,
	member_id: string,
	input: {
		responsibilities: string;
		model_id: string;
		allowed_tools: readonly string[];
		/** The member agent's own name and instructions, when edited too. */
		agent?: { name: string; instructions: string };
	},
) {
	if (!is_id(factory_id) || !is_id(member_id))
		throw new TypeError('Invalid factory or member.');

	const agent = input.agent && {
		name: input.agent.name.trim(),
		instructions: input.agent.instructions.trim(),
	};

	if (agent && (!agent.name || !agent.instructions))
		throw new TypeError('A member needs a name and instructions.');

	const responsibilities = input.responsibilities.trim();
	const model_id = input.model_id.trim();

	if (!responsibilities || !model_id)
		throw new TypeError(
			'A member needs a model and responsibilities.',
		);

	if (
		!v.safeParse(
			v.array(v.picklist(['shell', 'classify'])),
			input.allowed_tools,
		).success
	)
		throw new TypeError(
			'Allowed tools must be supported tool names.',
		);

	await run_model_connection(db, tenant_id, model_id);

	const change: Parameters<typeof db_update_factory_member>[4] = {
		responsibilities,
		model_id,
		allowed_tools: [...new Set(input.allowed_tools)],
	};

	if (agent) change.agent = agent;

	return db_update_factory_member(
		db,
		tenant_id,
		factory_id,
		member_id,
		change,
	);
}

/** Both role presets new factory members start from, lead first. */
export function get_factory_presets(db: Db, tenant_id: string) {
	return list_factory_presets(db, tenant_id);
}

/** Saves the tenant's version of a role preset. New factories use it. */
export async function save_factory_preset(
	db: Db,
	tenant_id: string,
	role: FactoryPreset['role'],
	input: {
		name: string;
		instructions: string;
		responsibilities: string;
		model_id: string;
		allowed_tools: readonly string[];
	},
) {
	const preset = {
		name: input.name.trim(),
		instructions: input.instructions.trim(),
		responsibilities: input.responsibilities.trim(),
		model_id: input.model_id.trim(),
		allowed_tools: [...new Set(input.allowed_tools)],
	};

	if (
		!preset.name ||
		!preset.instructions ||
		!preset.responsibilities ||
		!preset.model_id
	)
		throw new TypeError(
			'A preset needs a name, instructions, responsibilities and a model.',
		);

	if (
		!v.safeParse(
			v.array(v.picklist(['shell', 'classify'])),
			preset.allowed_tools,
		).success
	)
		throw new TypeError(
			'Allowed tools must be supported tool names.',
		);

	await run_model_connection(db, tenant_id, preset.model_id);
	await upsert_factory_preset(db, tenant_id, role, preset);
}

/** Back to the built-in preset for a role. */
export function reset_factory_preset(
	db: Db,
	tenant_id: string,
	role: FactoryPreset['role'],
) {
	return delete_factory_preset(db, tenant_id, role);
}

export function list_factories(db: Db, tenant_id: string) {
	return db_list_factories(db, tenant_id);
}

/** Follow a tenant's factories; notifications are only wakeups. */
export async function* follow_factories(
	db: Db,
	tenant_id: string,
	options: { signal?: AbortSignal; fallback_ms?: number } = {},
) {
	let last: string | undefined;

	const changes = wakes(
		(wake) =>
			db.listen('factories_changed', (payload) => {
				if (payload === undefined || payload === tenant_id) wake();
			}),
		options,
	);

	for await (const _ of changes) {
		const factories = await db_list_factories(db, tenant_id);
		const snapshot = JSON.stringify(factories);

		if (snapshot === last) continue;
		last = snapshot;
		yield factories;
	}
}

export function get_factory(
	db: Db,
	tenant_id: string,
	factory_id: string,
) {
	return is_id(factory_id)
		? db_get_factory(db, tenant_id, factory_id)
		: Promise.resolve(undefined);
}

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

	const [participants, messages, turns, opened_from] =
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
		]);

	return { thread, participants, messages, turns, opened_from };
}

/** Follow committed product messages; notifications are only wakeups. */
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
			db.listen('factory_messages_changed', (payload) => {
				if (payload === undefined || payload === thread_id) wake();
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
	const factory = await db_get_factory(db, tenant_id, factory_id);
	const recipients = [];

	for (const agent_id of recipient_ids) {
		const member = factory?.members.find(
			(item) => item.agent_id === agent_id,
		);

		if (!member) throw new TypeError('No such factory member.');

		recipients.push({
			agent_id,
			model_id: member.model_id,
			connection_id: await run_model_connection(
				db,
				tenant_id,
				member.model_id,
			),
		});
	}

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

			const connection_id = await run_model_connection(
				db,
				tenant_id,
				member.model_id,
			).catch(() => undefined);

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

/**
 * Sets how a factory's rooms run. A blank conversation prompt or a
 * null turn limit restores the built-in.
 */
export function set_factory_settings(
	db: Db,
	tenant_id: string,
	factory_id: string,
	settings: {
		conversation_prompt: string;
		turn_limit: number | null;
		listen: boolean;
	},
) {
	const prompt = settings.conversation_prompt.trim();

	if (prompt.length > 20000)
		throw new TypeError('The conversation prompt is too long.');

	if (
		settings.turn_limit !== null &&
		(!Number.isInteger(settings.turn_limit) ||
			settings.turn_limit < 1 ||
			settings.turn_limit > 2147483647)
	)
		throw new TypeError(
			'The turn limit must be a whole number above 0.',
		);

	return is_id(factory_id)
		? update_factory_settings(db, tenant_id, factory_id, {
				conversation_prompt: prompt || null,
				turn_limit: settings.turn_limit,
				listen: settings.listen,
			})
		: Promise.resolve(false);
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
