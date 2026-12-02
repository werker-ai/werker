import type { ApiKey, ApiKeyAccess } from '@werkerai/domain';
import type { Db } from './client/client.ts';

// Never key_hash: a listed key cannot be matched to a stored one.
const key_columns = `id, member_id, name, key_start, can_write, can_answer,
	expires_at::text, last_used_at::text, created_at::text`;

/** A key with the membership it belongs to. */
export type ApiKeyRow = ApiKey & { readonly member_id: string };

/** A usable key, and the person it acts as. */
export type FoundApiKey = ApiKeyAccess & {
	readonly id: string;
	readonly workspace_id: string;
	readonly user_id: string;
	readonly email: string;
	readonly role: string;
};

export function insert_api_key(
	db: Db,
	workspace_id: string,
	key: ApiKeyAccess & {
		member_id: string;
		name: string;
		key_hash: string;
		key_start: string;
		days: number;
	},
) {
	return db.with_workspace(workspace_id, async (client) => {
		const { rows } = await client.query<ApiKeyRow>(
			`INSERT INTO api_keys
			   (workspace_id, member_id, name, key_hash, key_start,
			    can_write, can_answer, expires_at)
			 VALUES ($1, $2, $3, $4, $5, $6, $7,
			         now() + make_interval(days => $8))
			 RETURNING ${key_columns}`,
			[
				workspace_id,
				key.member_id,
				key.name,
				key.key_hash,
				key.key_start,
				key.can_write,
				key.can_answer,
				key.days,
			],
		);

		const row = rows[0];

		if (!row) throw new Error('The API key was not saved.');

		return row;
	});
}

/** A workspace's keys, or only one membership's, newest first. */
export function list_api_keys(
	db: Db,
	workspace_id: string,
	member_id: string | null = null,
) {
	return db.with_workspace(workspace_id, async (client) => {
		const { rows } = await client.query<ApiKeyRow>(
			`SELECT ${key_columns} FROM api_keys
			 WHERE $1::uuid IS NULL OR member_id = $1
			 ORDER BY created_at DESC, id`,
			[member_id],
		);

		return rows;
	});
}

/** Deletes a key, which stops it at once. Returns it, if there was one. */
export function delete_api_key(
	db: Db,
	workspace_id: string,
	member_id: string,
	key_id: string,
) {
	return db.with_workspace(workspace_id, async (client) => {
		const { rows } = await client.query<ApiKeyRow>(
			`DELETE FROM api_keys WHERE id = $1 AND member_id = $2
			 RETURNING ${key_columns}`,
			[key_id, member_id],
		);

		return rows[0];
	});
}

/** The usable key with this hash, and whose it is. */
export async function find_api_key(db: Db, key_hash: string) {
	const { rows } = await db.query<FoundApiKey>(
		'SELECT * FROM find_api_key($1)',
		[key_hash],
	);

	return rows[0];
}

/** Records that a key was used, at most once a minute. */
export function touch_api_key(
	db: Db,
	workspace_id: string,
	key_id: string,
) {
	return db.with_workspace(workspace_id, async (client) => {
		await client.query(
			`UPDATE api_keys SET last_used_at = now()
			 WHERE id = $1 AND (last_used_at IS NULL
			   OR last_used_at < now() - interval '1 minute')`,
			[key_id],
		);
	});
}
