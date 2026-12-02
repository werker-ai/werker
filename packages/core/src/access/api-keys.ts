import {
	find_membership,
	list_member_ids,
	list_workspace_members,
} from '@werkerai/auth';
import {
	delete_api_key,
	find_api_key,
	insert_api_key,
	list_api_keys,
	touch_api_key,
	type ApiKeyRow,
} from '@werkerai/db';
import {
	api_key_days,
	api_key_name_length,
	api_key_prefix,
	type ApiKey,
	type ApiKeyAccess,
	type ApiKeyDays,
	type MemberApiKey,
	type Membership,
} from '@werkerai/domain';
import { createHash, randomBytes } from 'node:crypto';
import {
	has_permission,
	member_to_change,
	with_overrides,
	type Auth,
} from './access.ts';
import type { Database } from '../database.ts';
import { is_id } from '../ids.ts';

/** A signed-in member acting on API keys. */
export type KeyOwner = {
	readonly id: string;
	readonly membership: Membership;
};

/** Who a request with a key acts as, and what the key lets it do. */
export type KeyHolder = {
	readonly user_id: string;
	readonly email: string;
	readonly membership: Membership;
	readonly key: ApiKeyAccess & {
		readonly id: string;
		/** Its first characters, to name it by. */
		readonly start: string;
	};
};

// 32 random bytes: nothing to guess, so a plain hash is enough.
const key_pattern = new RegExp(`^${api_key_prefix}[\\w-]{43}$`);

const key_start_length = api_key_prefix.length + 6;

const hash_key = (key: string) =>
	createHash('sha256').update(key).digest('hex');

/** A key as it is shown, without the membership's ID. */
const listed = (row: ApiKeyRow): ApiKey => ({
	id: row.id,
	name: row.name,
	key_start: row.key_start,
	can_write: row.can_write,
	can_answer: row.can_answer,
	expires_at: row.expires_at,
	last_used_at: row.last_used_at,
	created_at: row.created_at,
});

async function member_id_of(
	auth: Auth,
	workspace_id: string,
	user_id: string,
) {
	const member_id = (await list_member_ids(auth, workspace_id)).get(
		user_id,
	);

	if (!member_id) throw new TypeError('No such member.');

	return member_id;
}

/**
 * Makes a key for the signed-in member. `key` is the only time the key
 * itself exists outside its owner's hands: only its hash is stored.
 */
export async function create_api_key(
	auth: Auth,
	db: Database,
	owner: KeyOwner,
	input: ApiKeyAccess & { name: string; days: ApiKeyDays },
): Promise<{ key: string; api_key: ApiKey }> {
	const name = input.name.trim();

	if (!name || name.length > api_key_name_length)
		throw new TypeError(
			`A key needs a name of at most ${api_key_name_length} characters.`,
		);

	if (!api_key_days.includes(input.days))
		throw new TypeError('Choose how long the key lasts.');

	if (input.can_answer && !input.can_write)
		throw new TypeError(
			'A key that answers must be able to write too.',
		);

	const { workspace_id } = owner.membership;
	const key = `${api_key_prefix}${randomBytes(32).toString('base64url')}`;

	const row = await insert_api_key(db, workspace_id, {
		member_id: await member_id_of(auth, workspace_id, owner.id),
		name,
		key_hash: hash_key(key),
		key_start: key.slice(0, key_start_length),
		can_write: input.can_write,
		can_answer: input.can_answer,
		days: input.days,
	});

	return { key, api_key: listed(row) };
}

/** The signed-in member's own keys, newest first. */
export async function list_own_api_keys(
	auth: Auth,
	db: Database,
	owner: KeyOwner,
): Promise<ApiKey[]> {
	const { workspace_id } = owner.membership;

	const rows = await list_api_keys(
		db,
		workspace_id,
		await member_id_of(auth, workspace_id, owner.id),
	);

	return rows.map(listed);
}

/** Every member's keys, for someone who may change members. */
export async function list_member_api_keys(
	auth: Auth,
	db: Database,
	actor: Membership,
): Promise<MemberApiKey[]> {
	if (!has_permission(actor, 'update:member')) return [];

	const [members, ids, rows] = await Promise.all([
		list_workspace_members(auth, actor.workspace_id),
		list_member_ids(auth, actor.workspace_id),
		list_api_keys(db, actor.workspace_id),
	]);

	const owners = new Map(
		members.map((member) => [ids.get(member.user_id), member]),
	);

	return rows.flatMap((row) => {
		const owner = owners.get(row.member_id);

		return owner
			? [
					{
						...listed(row),
						user_id: owner.user_id,
						email: owner.email,
					},
				]
			: [];
	});
}

async function revoke(
	auth: Auth,
	db: Database,
	workspace_id: string,
	user_id: string,
	key_id: string,
) {
	if (!is_id(key_id)) return undefined;

	const row = await delete_api_key(
		db,
		workspace_id,
		await member_id_of(auth, workspace_id, user_id),
		key_id,
	);

	return row && listed(row);
}

/** Revokes one of the signed-in member's own keys. */
export function revoke_own_api_key(
	auth: Auth,
	db: Database,
	owner: KeyOwner,
	key_id: string,
) {
	return revoke(
		auth,
		db,
		owner.membership.workspace_id,
		owner.id,
		key_id,
	);
}

/**
 * Revokes a member's key, for someone who may change that member: the
 * same limits as changing their role.
 */
export async function revoke_member_api_key(
	auth: Auth,
	db: Database,
	actor: KeyOwner,
	input: { user_id: string; key_id: string },
) {
	const member = await member_to_change(
		auth,
		actor.membership,
		actor.id,
		input.user_id,
		'update:member',
	);

	return revoke(
		auth,
		db,
		actor.membership.workspace_id,
		member.user_id,
		input.key_id,
	);
}

/** The key in an `Authorization: Bearer` header, if there is one. */
export function bearer_key(headers: Headers) {
	return /^Bearer\s+(\S+)$/i.exec(
		headers.get('authorization') ?? '',
	)?.[1];
}

/**
 * Who a request with this key acts as, with their role as it is now;
 * null when the key is unknown, expired or no longer usable. A database
 * failure is thrown, so it is never read as a refused key.
 */
export async function check_api_key(
	auth: Auth,
	db: Database,
	key: string | undefined,
): Promise<KeyHolder | null> {
	if (!key || !key_pattern.test(key)) return null;

	const found = await find_api_key(db, hash_key(key));

	if (!found) return null;

	const membership = await find_membership(auth, found.user_id);

	if (membership?.workspace_id !== found.workspace_id) return null;

	await touch_api_key(db, found.workspace_id, found.id);

	return {
		user_id: found.user_id,
		email: found.email,
		membership: await with_overrides(db, membership),
		key: {
			id: found.id,
			start: key.slice(0, key_start_length),
			can_write: found.can_write,
			can_answer: found.can_answer,
		},
	};
}
