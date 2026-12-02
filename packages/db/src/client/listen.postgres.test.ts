import pg from 'pg';
import { expect } from 'vitest';
import { pg_test, test_database } from '../testing.ts';

async function until(check: () => boolean, ms: number) {
	const deadline = Date.now() + ms;

	while (!check()) {
		if (Date.now() > deadline) return false;
		await new Promise((done) => setTimeout(done, 50));
	}

	return true;
}

pg_test(
	'the LISTEN connection comes back after Postgres refused it, and asks handlers to read again',
	async () => {
		const { name, owner, owner_url, db, drop } =
			await test_database();

		const server_url = new URL(owner_url);

		server_url.pathname = '/postgres';

		const control = new pg.Client({
			connectionString: server_url.href,
		});

		await control.connect();

		const seen: (string | undefined)[] = [];

		try {
			await db.listen('listen_test', (payload) => seen.push(payload));
			await owner.query("NOTIFY listen_test, 'one'");
			expect(await until(() => seen.includes('one'), 5_000)).toBe(
				true,
			);

			// Drop the listener while new connections are refused: the first
			// attempt to reconnect fails, and it must keep trying.
			await control.query(
				`ALTER DATABASE "${name}" ALLOW_CONNECTIONS false`,
			);
			await control.query(
				`SELECT pg_terminate_backend(pid) FROM pg_stat_activity
				 WHERE datname = $1 AND usename = 'werker_app'
				   AND query LIKE 'LISTEN%'`,
				[name],
			);
			await new Promise((done) => setTimeout(done, 1_500));
			expect(seen).toEqual(['one']);

			await control.query(
				`ALTER DATABASE "${name}" ALLOW_CONNECTIONS true`,
			);
			expect(await until(() => seen.includes(undefined), 8_000)).toBe(
				true,
			);

			await owner.query("NOTIFY listen_test, 'two'");
			expect(await until(() => seen.includes('two'), 5_000)).toBe(
				true,
			);
		} finally {
			await control.query(
				`ALTER DATABASE "${name}" ALLOW_CONNECTIONS true`,
			);
			await control.end();
			await drop();
		}
	},
	30_000,
);
