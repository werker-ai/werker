import pg from 'pg';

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

/**
 * Called with a notification's payload, or with `undefined` after a
 * reconnect: notifications sent while disconnected are lost, so the
 * handler should treat everything as possibly changed.
 */
export type NotificationHandler = (
	payload: string | undefined,
) => void;

export type Db = {
	/** One statement outside any tenant scope (sees no tenant rows). */
	query: Queryable['query'];
	/** A transaction scoped to one tenant by row-level security. */
	with_tenant<T>(
		tenant_id: string,
		fn: (client: Queryable) => Promise<T>,
	): Promise<T>;
	/**
	 * A transaction scoped to one signed-in user: their own user row,
	 * sessions and memberships, and the tenants they belong to.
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
	const handlers = new Map<string, Set<NotificationHandler>>();
	let listener: Promise<pg.Client> | undefined;
	let closed = false;

	// LISTEN binds to a session, so it needs its own connection.
	const connect_listener = (): Promise<pg.Client> => {
		listener ??= (async () => {
			const client = new pg.Client({ connectionString: url });
			client.on('notification', (message) => {
				for (const handler of handlers.get(message.channel) ?? [])
					handler(message.payload ?? '');
			});
			client.on('error', () => {});
			client.on('end', () => {
				listener = undefined;

				if (closed) return;
				setTimeout(() => {
					void connect_listener().then(() => {
						for (const set of handlers.values())
							for (const handler of set) handler(undefined);
					});
				}, 1_000);
			});
			await client.connect();

			for (const channel of handlers.keys())
				await client.query(`LISTEN "${channel}"`);

			return client;
		})();

		return listener;
	};

	/** One transaction with a row-level security setting applied. */
	const scoped = async <T>(
		setting: 'app.tenant_id' | 'app.user_id',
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
		with_tenant(tenant_id, fn) {
			return scoped('app.tenant_id', tenant_id, fn);
		},
		with_user(user_id, fn) {
			return scoped('app.user_id', user_id, fn);
		},
		async listen(channel, handler) {
			if (!/^[a-z_][a-z0-9_]*$/.test(channel)) {
				throw new Error(`Invalid channel name: ${channel}`);
			}

			let set = handlers.get(channel);
			const first = !set;

			if (!set) handlers.set(channel, (set = new Set()));
			set.add(handler);
			const client = await connect_listener();

			if (first) await client.query(`LISTEN "${channel}"`);

			return () => {
				set.delete(handler);
			};
		},
		async close() {
			closed = true;
			const client = await listener?.catch(() => undefined);
			await client?.end().catch(() => {});
			await pool.end();
		},
	};
}
