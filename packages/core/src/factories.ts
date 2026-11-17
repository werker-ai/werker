import {
	archive_factory_thread as db_archive_factory_thread,
	get_factory as db_get_factory,
	list_factories as db_list_factories,
	list_factory_threads as db_list_factory_threads,
	update_factory_member as db_update_factory_member,
	enqueue_factory_message,
	insert_factory,
	insert_factory_thread,
	list_factory_messages,
	type Db,
} from '@werkerai/db';
import { factory_preset, type FactoryInput } from '@werkerai/domain';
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
	},
) {
	if (!is_id(factory_id) || !is_id(member_id))
		throw new TypeError('Invalid factory or member.');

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

	return db_update_factory_member(
		db,
		tenant_id,
		factory_id,
		member_id,
		{
			responsibilities,
			model_id,
			allowed_tools: [...new Set(input.allowed_tools)],
		},
	);
}

export function list_factories(db: Db, tenant_id: string) {
	return db_list_factories(db, tenant_id);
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

	return {
		thread,
		messages: await list_factory_messages(
			db,
			tenant_id,
			factory_id,
			thread_id,
		),
	};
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

export async function send_factory_message(
	db: Db,
	tenant_id: string,
	factory_id: string,
	thread_id: string,
	input: {
		content: string;
		recipient_agent_id: string;
		idempotency_key: string;
	},
) {
	const content = input.content.trim();
	const idempotency_key = input.idempotency_key.trim();

	if (
		!is_id(factory_id) ||
		!is_id(thread_id) ||
		!is_id(input.recipient_agent_id) ||
		!content ||
		!idempotency_key ||
		idempotency_key.length > 200
	)
		throw new TypeError(
			'A message needs a thread, recipient, content and idempotency key.',
		);
	const factory = await db_get_factory(db, tenant_id, factory_id);

	const member = factory?.members.find(
		(item) => item.agent_id === input.recipient_agent_id,
	);

	if (!member) throw new TypeError('No such factory member.');

	const connection_id = await run_model_connection(
		db,
		tenant_id,
		member.model_id,
	);

	return enqueue_factory_message(
		db,
		tenant_id,
		factory_id,
		thread_id,
		{
			content,
			recipient_agent_id: input.recipient_agent_id,
			idempotency_key,
			connection_id,
			model_id: member.model_id,
		},
	);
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
