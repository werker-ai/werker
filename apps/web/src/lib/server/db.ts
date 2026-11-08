import { POSTGRES_PORT, WERKER_DATABASE_URL } from '$app/env/private';
import { error } from '@sveltejs/kit';
import pg from 'pg';

// Local development default for the restricted app role; not a secret.
const APP_URL =
	WERKER_DATABASE_URL ??
	`postgres://werker_app:werker_app@127.0.0.1:${POSTGRES_PORT}/werker`;

export const pool = new pg.Pool({
	connectionString: APP_URL,
	max: 5,
});

/** Runs `fn` in a transaction scoped to one tenant by row-level security. */
export async function with_tenant<T>(
	tenant_id: string,
	fn: (client: pg.PoolClient) => Promise<T>,
): Promise<T> {
	const client = await pool.connect();
	try {
		await client.query('BEGIN');
		await client.query(
			`SELECT set_config('app.tenant_id', $1, true)`,
			[tenant_id],
		);
		const result = await fn(client);
		await client.query('COMMIT');
		return result;
	} catch (failure) {
		await client.query('ROLLBACK').catch(() => {});
		throw failure;
	} finally {
		client.release();
	}
}

/**
 * Spike stand-in for sign-in: the tenant comes from `?tenant=` by name.
 */
export async function dev_tenant(url: URL): Promise<string> {
	const name = url.searchParams.get('tenant') ?? 'tenant-a';
	const { rows } = await pool.query<{ id: string | null }>(
		'SELECT dev_tenant_id($1) AS id',
		[name],
	);
	const id = rows[0]?.id;
	if (!id) error(404, 'Not found');
	return id;
}

type Waker = () => void;
const wakers = new Map<string, Set<Waker>>();
let listening: Promise<void> | undefined;
let listener: pg.Client | undefined;
let shutting_down = false;

// adapter-node emits this on SIGTERM/SIGINT; open connections would
// otherwise keep the process alive.
process.once('sveltekit:shutdown', () => {
	shutting_down = true;
	void listener?.end().catch(() => {});
	void pool.end().catch(() => {});
});

/** One LISTEN connection per process, reconnecting on drop. */
function listen(): Promise<void> {
	listening ??= (async () => {
		const client = new pg.Client({ connectionString: APP_URL });
		listener = client;
		client.on('notification', (message) => {
			for (const wake of wakers.get(message.payload ?? '') ?? [])
				wake();
		});
		client.on('error', () => {});
		client.on('end', () => {
			listening = undefined;
			if (shutting_down) return;
			// Notifications sent while disconnected are lost: wake everyone.
			setTimeout(() => {
				void listen().then(() => {
					for (const set of wakers.values())
						for (const wake of set) wake();
				});
			}, 1_000);
		});
		await client.connect();
		await client.query('LISTEN run_events');
	})();
	return listening;
}

/** Calls `wake` whenever the run publishes an event or changes status. */
export async function subscribe(run_id: string, wake: Waker) {
	await listen();
	let set = wakers.get(run_id);
	if (!set) wakers.set(run_id, (set = new Set()));
	set.add(wake);
	return () => {
		set.delete(wake);
		if (!set.size) wakers.delete(run_id);
	};
}
