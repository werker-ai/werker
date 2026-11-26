import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { expect, test } from 'vitest';
import {
	create_db,
	local_app_url,
	local_owner_url,
} from './client.ts';
import {
	read_instance_settings,
	read_sandbox_key,
	update_instance_settings,
} from './instance-settings.ts';

// Opt in against a disposable Postgres server, never the normal development DB.
// The case creates and drops its own database on this port.
const integration =
	process.env.WERKER_CONNECTIONS_PG_TEST === '1' ? test : test.skip;

const port = process.env.WERKER_PG_TEST_PORT || '55440';

const schema = readFileSync(
	new URL('../sql/001_schema.sql', import.meta.url),
	'utf8',
);

function database_url(url: string, database: string) {
	const parsed = new URL(url);
	parsed.pathname = `/${database}`;

	return parsed.href;
}

integration(
	'each sandbox provider keeps its own key, and only the chosen one’s is used',
	async () => {
		const name = `instance_settings_${randomUUID().replaceAll('-', '')}`;

		const server = new pg.Pool({
			connectionString: database_url(
				local_owner_url(port),
				'postgres',
			),
		});

		await server.query(`CREATE DATABASE "${name}"`);

		const owner = new pg.Pool({
			connectionString: database_url(local_owner_url(port), name),
		});

		const db = create_db(database_url(local_app_url(port), name));

		try {
			await owner.query(schema);

			await update_instance_settings(db, {
				sandbox_adapter: 'daytona',
				sandbox_host: 'https://app.daytona.io/api',
			});
			await update_instance_settings(db, {
				sandbox_key: 'sealed-key',
			});

			// Saving the same provider again, or anything else, keeps it.
			await update_instance_settings(db, {
				sandbox_adapter: 'daytona',
				sandbox_image: 'node:24-alpine',
			});
			expect(await read_sandbox_key(db)).toBe('sealed-key');

			// Another provider must never be sent this one's key.
			await update_instance_settings(db, {
				sandbox_adapter: 'docker-cloud',
				sandbox_host: 'https://connect.docker.com/sandboxes',
			});
			expect(await read_sandbox_key(db)).toBeNull();
			expect(await read_instance_settings(db)).toMatchObject({
				sandbox_adapter: 'docker-cloud',
				sandbox_host: 'https://connect.docker.com/sandboxes',
				sandbox_key_set: false,
			});

			// It gets a key of its own.
			await update_instance_settings(db, {
				sandbox_key: 'docker-key',
			});
			expect(await read_sandbox_key(db)).toBe('docker-key');

			// Switching back uses the key saved for that provider.
			await update_instance_settings(db, {
				sandbox_adapter: 'daytona',
				sandbox_host: 'https://app.daytona.io/api',
			});
			expect(await read_sandbox_key(db)).toBe('sealed-key');
			expect((await read_instance_settings(db)).sandbox_key_set).toBe(
				true,
			);

			// A key saved with the change of provider is the new one's.
			await update_instance_settings(db, {
				sandbox_adapter: 'daytona',
				sandbox_key: 'daytona-key',
			});
			expect(await read_sandbox_key(db)).toBe('daytona-key');

			// Removing a key removes only the chosen provider's.
			await update_instance_settings(db, { sandbox_key: null });
			expect(await read_sandbox_key(db)).toBeNull();
			await update_instance_settings(db, {
				sandbox_adapter: 'docker-cloud',
				sandbox_host: 'https://connect.docker.com/sandboxes',
			});
			expect(await read_sandbox_key(db)).toBe('docker-key');

			// The app role cannot read the keys of the other providers.
			await expect(
				db.query('SELECT * FROM sandbox_provider_keys'),
			).rejects.toThrow(/permission denied/);

			await expect(
				update_instance_settings(db, {
					// @ts-expect-error not a sandbox adapter
					sandbox_adapter: 'elsewhere',
				}),
			).rejects.toThrow(/check constraint/);
		} finally {
			await db.close();
			await owner.end();
			await server.query(`DROP DATABASE "${name}" WITH (FORCE)`);
			await server.end();
		}
	},
	30_000,
);
