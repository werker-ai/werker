import { require_permission } from '#lib/server/access.js';
import { db } from '#lib/server/db.js';
import { while_permitted } from '#lib/server/live.js';
import { command, getRequestEvent, query } from '$app/server';
import { error } from '@sveltejs/kit';
import {
	archive_factory_thread as core_archive_factory_thread,
	create_factory as core_create_factory,
	create_factory_thread as core_create_factory_thread,
	get_factory as core_get_factory,
	get_factory_thread as core_get_factory_thread,
	send_factory_message as core_send_factory_message,
	update_factory_member as core_update_factory_member,
	follow_factory_thread,
	has_permission,
	list_factories,
	list_factory_threads,
} from '@werkerai/core';
import type { Permission } from '@werkerai/domain';
import * as v from 'valibot';

const membership_for = (permission: Permission) =>
	require_permission(getRequestEvent(), permission, {
		redirect_to_sign_in: false,
	});

/** A use case's TypeError is the caller's mistake: a 400 with its message. */
async function checked<T>(work: () => Promise<T>) {
	try {
		return await work();
	} catch (failure) {
		if (failure instanceof TypeError) error(400, failure.message);
		throw failure;
	}
}

const id = v.pipe(v.string(), v.minLength(1));
const thread_key = v.object({ factory_id: id, thread_id: id });

export const get_factories = query(async () => {
	const membership = membership_for('view:agent');

	return {
		factories: await list_factories(db, membership.tenant_id),
		can_create: has_permission(membership, 'create:agent'),
	};
});

export const get_factory = query(id, async (factory_id) => {
	const membership = membership_for('view:agent');

	const factory = await core_get_factory(
		db,
		membership.tenant_id,
		factory_id,
	);

	if (!factory) error(404, 'Not found');

	return factory;
});

export const get_factory_threads = query(id, (factory_id) => {
	const membership = membership_for('view:agent');

	return list_factory_threads(db, membership.tenant_id, factory_id);
});

export const get_factory_thread = query(
	thread_key,
	async ({ factory_id, thread_id }) => {
		const membership = membership_for('view:agent');

		const thread = await core_get_factory_thread(
			db,
			membership.tenant_id,
			factory_id,
			thread_id,
		);

		if (!thread) error(404, 'Not found');

		return thread;
	},
);

export const watch_factory_thread = query.live(
	thread_key,
	async function* ({ factory_id, thread_id }) {
		const event = getRequestEvent();

		const membership = require_permission(event, 'view:agent', {
			redirect_to_sign_in: false,
		});

		const feed = follow_factory_thread(
			db,
			membership.tenant_id,
			factory_id,
			thread_id,
			{
				signal: event.request.signal,
			},
		);

		for await (const detail of while_permitted(
			event,
			membership,
			'view:agent',
			feed,
		)) {
			if (!detail) error(404, 'Not found');
			yield detail;
		}
	},
);

export const create_factory = command(
	v.object({
		name: id,
		description: v.string(),
		members: v.array(
			v.object({
				agent_id: id,
				model_id: id,
				responsibilities: id,
				role: v.picklist(['lead', 'member']),
				allowed_tools: v.array(v.picklist(['shell', 'classify'])),
			}),
		),
	}),
	async (input) => {
		const membership = membership_for('create:agent');

		const factory_id = await checked(() =>
			core_create_factory(db, membership.tenant_id, input),
		);

		void get_factories().refresh();

		return factory_id;
	},
);

export const update_factory_member = command(
	v.object({
		factory_id: id,
		member_id: id,
		model_id: id,
		responsibilities: id,
		allowed_tools: v.array(v.picklist(['shell', 'classify'])),
	}),
	async ({ factory_id, member_id, ...input }) => {
		const membership = membership_for('update:agent');

		if (
			!(await checked(() =>
				core_update_factory_member(
					db,
					membership.tenant_id,
					factory_id,
					member_id,
					input,
				),
			))
		)
			error(404, 'Not found');
	},
);

export const create_factory_thread = command(
	v.object({ factory_id: id, subject: id }),
	async ({ factory_id, subject }) => {
		const membership = membership_for('run:agent');

		const thread_id = await checked(() =>
			core_create_factory_thread(
				db,
				membership.tenant_id,
				factory_id,
				{ subject },
			),
		);

		if (!thread_id) error(404, 'Not found');
		void get_factory_threads(factory_id).refresh();

		return thread_id;
	},
);

export const archive_factory_thread = command(
	thread_key,
	async ({ factory_id, thread_id }) => {
		const membership = membership_for('run:agent');

		const archived = await core_archive_factory_thread(
			db,
			membership.tenant_id,
			factory_id,
			thread_id,
		);

		if (!archived) error(404, 'Open thread not found');
		await Promise.all([
			get_factory_threads(factory_id).refresh(),
			get_factory_thread({ factory_id, thread_id }).refresh(),
		]);
	},
);

export const send_factory_message = command(
	v.object({
		factory_id: id,
		thread_id: id,
		recipient_agent_id: id,
		content: id,
		idempotency_key: id,
	}),
	async ({ factory_id, thread_id, ...input }) => {
		const membership = membership_for('run:agent');
		await checked(() =>
			core_send_factory_message(
				db,
				membership.tenant_id,
				factory_id,
				thread_id,
				input,
			),
		);
		await get_factory_thread({ factory_id, thread_id }).refresh();
	},
);
