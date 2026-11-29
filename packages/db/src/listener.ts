import pg from 'pg';
import { reconnect_delay } from './listen-backoff.ts';

/**
 * Called with a notification's payload, or with `undefined` after a
 * reconnect: notifications sent while disconnected are lost, so the
 * handler should treat everything as possibly changed.
 */
export type NotificationHandler = (
	payload: string | undefined,
) => void;

type Handlers = Map<string, Set<NotificationHandler>>;

/** After a reconnect: every handler reads again what it follows. */
function wake_all(handlers: Handlers) {
	for (const set of handlers.values())
		for (const handler of set) handler(undefined);
}

/** A channel name is quoted into LISTEN, so only plain names are allowed. */
function check_channel(channel: string) {
	if (!/^[a-z_][a-z0-9_]*$/.test(channel)) {
		throw new Error(`Invalid channel name: ${channel}`);
	}
}

/**
 * One LISTEN connection shared by every handler (LISTEN binds to a
 * session, so it cannot use the pool). When it drops it is opened
 * again, one second after, doubling to thirty while Postgres stays
 * down, and every handler is then called with no payload.
 */
export function create_listener(url: string) {
	const handlers: Handlers = new Map();
	let listener: Promise<pg.Client> | undefined;
	let current: pg.Client | undefined;
	let failures = 0;
	let retry: ReturnType<typeof setTimeout> | undefined;
	let closed = false;

	const schedule_reconnect = () => {
		if (closed || retry) return;
		retry = setTimeout(() => {
			retry = undefined;
			connect().then(
				() => {
					failures = 0;
					wake_all(handlers);
				},
				() => {
					failures += 1;
					schedule_reconnect();
				},
			);
		}, reconnect_delay(failures));
		retry.unref();
	};

	const open = async () => {
		const client = new pg.Client({ connectionString: url });
		let connected = false;

		current = client;
		client.on('notification', (message) => {
			for (const handler of handlers.get(message.channel) ?? [])
				handler(message.payload ?? '');
		});
		client.on('error', () => {});
		client.on('end', () => {
			// A failed attempt is retried by schedule_reconnect; one that
			// ends after a newer one started is no longer the listener.
			if (!connected || client !== current) return;
			listener = undefined;
			schedule_reconnect();
		});

		try {
			await client.connect();
			connected = true;

			for (const channel of handlers.keys())
				await client.query(`LISTEN "${channel}"`);
		} catch (cause) {
			await client.end().catch(() => {});
			throw cause;
		}

		return client;
	};

	const connect = (): Promise<pg.Client> => {
		if (listener) return listener;
		const attempt = open();

		listener = attempt;
		attempt.catch(() => {
			if (listener === attempt) listener = undefined;
		});

		return attempt;
	};

	return {
		/** Adds a handler; returns a function that removes it. */
		async listen(channel: string, handler: NotificationHandler) {
			check_channel(channel);

			let set = handlers.get(channel);
			const first = !set;

			if (!set) handlers.set(channel, (set = new Set()));
			set.add(handler);
			const client = await connect();

			if (first) await client.query(`LISTEN "${channel}"`);

			return () => {
				set.delete(handler);
			};
		},
		async close() {
			closed = true;
			clearTimeout(retry);
			const client = await listener?.catch(() => undefined);

			await client?.end().catch(() => {});
		},
	};
}
