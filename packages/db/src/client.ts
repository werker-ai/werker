import pg from 'pg';
import {
	create_listener,
	type NotificationHandler,
} from './listener.ts';

export type { NotificationHandler } from './listener.ts';

/** Local development defaults; not secrets. */
export function local_app_url(port = '54329') {
	return `postgres://werker_app:werker_app@127.0.0.1:${port}/werker`;
}

export function local_owner_url(port = '54329') {
	return `postgres://werker:werker@127.0.0.1:${port}/werker`;
}

export function local_auth_url(port = '54329') {
	return `postgres://werker_auth:werker_auth@127.0.0.1:${port}/werker?options=-c%20search_path%3Dauth`;
}

/** Postgres pool for Better Auth (role `werker_auth`, schema `auth`). */
export type AuthPool = pg.Pool;

/** A pool for Better Auth's own tables; it runs its own queries. */
export function create_auth_pool(url: string): AuthPool {
	return new pg.Pool({ connectionString: url, max: 5 });
}

export type Queryable = Pick<pg.PoolClient, 'query'>;

export type Db = {
	/** One statement outside any workspace scope (sees no workspace rows). */
	query: Queryable['query'];
	/** A transaction scoped to one workspace by row-level security. */
	with_workspace<T>(
		workspace_id: string,
		fn: (client: Queryable) => Promise<T>,
	): Promise<T>;
	/**
	 * A transaction scoped to one signed-in user: their own user row,
	 * sessions and memberships, and the workspaces they belong to.
	 */
	with_user<T>(
		user_id: string,
		fn: (client: Queryable) => Promise<T>,
	): Promise<T>;
	/** Shared LISTEN connection; returns an unsubscribe function. */
	listen(
		channel: string,
		handler: NotificationHandler,
	): Promise<() => void>;
	close(): Promise<void>;
};

export function create_db(url: string): Db {
	const pool = new pg.Pool({ connectionString: url, max: 5 });
	const listener = create_listener(url);

	/** One transaction with a row-level security setting applied. */
	const scoped = async <T>(
		setting: 'app.workspace_id' | 'app.user_id',
		value: string,
		fn: (client: Queryable) => Promise<T>,
	) => {
		const client = await pool.connect();

		try {
			await client.query('BEGIN');
			await client.query(`SELECT set_config($1, $2, true)`, [
				setting,
				value,
			]);
			const result = await fn(client);
			await client.query('COMMIT');

			return result;
		} catch (failure) {
			await client.query('ROLLBACK').catch(() => {});
			throw failure;
		} finally {
			client.release();
		}
	};

	return {
		// SAFETY: bind keeps pg's query but drops its overloads from the type.
		query: pool.query.bind(pool) as Queryable['query'],
		with_workspace(workspace_id, fn) {
			return scoped('app.workspace_id', workspace_id, fn);
		},
		with_user(user_id, fn) {
			return scoped('app.user_id', user_id, fn);
		},
		listen: (channel, handler) => listener.listen(channel, handler),
		async close() {
			await listener.close();
			await pool.end();
		},
	};
}
