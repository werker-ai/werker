import { audit } from '#lib/server/audit.js';
import { auth, db } from '#lib/server/db.js';
import {
	checked,
	found,
	membership_for,
} from '#lib/server/auth/guards.js';
import { command, getRequestEvent, query } from '$app/server';
import { error } from '@sveltejs/kit';
import {
	create_api_key as core_create_api_key,
	revoke_member_api_key as core_revoke_member_api_key,
	revoke_own_api_key as core_revoke_own_api_key,
	list_member_api_keys,
	list_own_api_keys,
	type KeyOwner,
} from '@werkerai/core';
import {
	api_key_days,
	api_key_name_length,
	type ApiKey,
} from '@werkerai/domain';
import * as v from 'valibot';

/** The signed-in member: keys are theirs, whatever their role. */
function owner(): KeyOwner {
	const user = getRequestEvent().locals.user;

	if (!user?.membership) error(404, 'Not found');

	return { id: user.id, membership: user.membership };
}

const key_entity = ({ id, key_start }: ApiKey) =>
	({
		type: 'api_key',
		id,
		label: key_start,
		role: 'primary',
	}) as const;

/** Records a revoked key, never the key itself. */
const audit_revoked = (
	workspace_id: string,
	key: ApiKey,
	whose: string,
) =>
	audit(workspace_id, {
		action: 'api_key.revoked',
		message: `Revoked ${whose} API key ${key.name}.`,
		entities: [key_entity(key)],
	});

/** The signed-in member's own keys. */
export const get_own_api_keys = query(() =>
	list_own_api_keys(auth(), db, owner()),
);

/** Every member's keys, for someone who may change members. */
export const get_member_api_keys = query(() =>
	list_member_api_keys(
		auth(),
		db,
		membership_for('configure:settings'),
	),
);

/** Makes a key. Its answer is the only time the key is shown. */
export const create_api_key = command(
	v.object({
		name: v.pipe(
			v.string(),
			v.trim(),
			v.minLength(1),
			v.maxLength(api_key_name_length),
		),
		can_write: v.boolean(),
		can_answer: v.boolean(),
		days: v.picklist(api_key_days),
	}),
	async (input) => {
		const by = owner();

		const { key, api_key } = await checked(() =>
			core_create_api_key(auth(), db, by, input),
		);

		await audit(by.membership.workspace_id, {
			action: 'api_key.created',
			message: `Made API key ${api_key.name}.`,
			entities: [key_entity(api_key)],
			data: {
				can_write: api_key.can_write,
				can_answer: api_key.can_answer,
				days: input.days,
			},
		});
		await get_own_api_keys().refresh();

		return key;
	},
);

/** Revokes one of the signed-in member's own keys. */
export const revoke_own_api_key = command(
	v.string(),
	async (key_id) => {
		const by = owner();

		const revoked = found(
			await checked(() =>
				core_revoke_own_api_key(auth(), db, by, key_id),
			),
		);

		await audit_revoked(by.membership.workspace_id, revoked, 'their');
		await get_own_api_keys().refresh();
	},
);

/** Revokes a member's key, for someone who may change that member. */
export const revoke_member_api_key = command(
	v.object({ user_id: v.string(), key_id: v.string() }),
	async (input) => {
		membership_for('update:member');

		const by = owner();

		const revoked = found(
			await checked(() =>
				core_revoke_member_api_key(auth(), db, by, input),
			),
		);

		await audit_revoked(
			by.membership.workspace_id,
			revoked,
			'a member’s',
		);
		await get_member_api_keys().refresh();
	},
);
