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
	insert_connection,
	list_connection_summaries,
	list_service_connections,
	read_connection,
	remove_connection,
	save_connection_check,
	update_connection,
	upsert_capability_binding,
} from './connections.ts';
import {
	list_connection_models,
	save_connection_models,
} from './models.ts';

// Opt in against a disposable Postgres server, never the normal development DB.
// Each case creates and drops its own database on this dedicated port.
const integration =
	process.env.WERKER_CONNECTIONS_PG_TEST === '1' ? test : test.skip;

const port = '55440';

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
	'schema and tenant-scoped connection lifecycle',
	async () => {
		const name = `connections_${randomUUID().replaceAll('-', '')}`;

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

			const tenant = randomUUID();
			const other = randomUUID();
			await owner.query(
				`INSERT INTO auth.organization (id, name, slug, "createdAt")
			VALUES ($1::uuid, 'One', $1::text, now()), ($2::uuid, 'Two', $2::text, now())`,
				[tenant, other],
			);

			const legacy = (
				await owner.query<{ id: string }>(
					"INSERT INTO connections (tenant_id, adapter) VALUES ($1, 'openai') RETURNING id",
					[tenant],
				)
			).rows[0]!.id;

			expect(
				(await list_connection_summaries(db, tenant))[0],
			).toMatchObject({
				id: legacy,
				name: 'openai',
				config: {},
				checked_at: null,
				check_error: null,
			});

			const old_secret = randomUUID();

			const connection = await insert_connection(db, tenant, {
				adapter: 'http',
				name: 'API',
				base_url: 'https://example.test',
				config: { auth: 'bearer' },
				secret: { id: old_secret, sealed: 'synthetic-ciphertext' },
				checked: true,
			});

			expect(
				await read_connection(db, other, connection),
			).toBeUndefined();
			await expect(
				remove_connection(db, other, connection),
			).rejects.toThrow('Unknown connection.');
			expect(await list_service_connections(db, other)).toEqual([]);
			expect(
				JSON.stringify(await list_connection_summaries(db, tenant)),
			).not.toContain('synthetic-ciphertext');
			expect(
				(await list_connection_summaries(db, tenant)).find(
					(row) => row.id === connection,
				)?.capabilities,
			).toEqual(['connections_list@1', 'connection_request@1']);
			await save_connection_check(db, tenant, connection, 0, {
				ok: false,
				message: 'Unavailable.',
			});
			expect(
				(await list_connection_summaries(db, tenant)).find(
					(row) => row.id === connection,
				)?.check_error,
			).toBe('Unavailable.');

			const replacement = {
				name: 'Updated',
				base_url: 'https://example.test',
				config: { auth: 'bearer' as const },
				secret: {
					id: randomUUID(),
					sealed: 'replacement-ciphertext',
				},
			};

			await update_connection(db, tenant, connection, 0, replacement);
			expect(
				(
					await owner.query('SELECT id FROM secrets WHERE id = $1', [
						old_secret,
					])
				).rowCount,
			).toBe(0);
			await expect(
				update_connection(db, tenant, connection, 0, replacement),
			).rejects.toThrow('changed or was removed');
			await expect(
				save_connection_check(db, tenant, connection, 0, {
					ok: false,
					message: 'Old result.',
				}),
			).rejects.toThrow('changed or was removed');
			expect(
				(await read_connection(db, tenant, connection))?.sealed,
			).toBe('replacement-ciphertext');
			await update_connection(db, tenant, connection, 1, {
				...replacement,
				secret: undefined,
			});
			expect(
				(await read_connection(db, tenant, connection))?.secret_id,
			).toBe(replacement.secret.id);

			await save_connection_models(
				db,
				tenant,
				connection,
				{ model_ids: ['current-model'] },
				2,
			);
			await save_connection_models(
				db,
				tenant,
				connection,
				{ model_ids: ['stale-model'] },
				1,
			);
			expect(
				(await list_connection_models(db, tenant)).find(
					(row) => row.id === connection,
				)?.model_ids,
			).toEqual(['current-model']);

			await upsert_capability_binding(db, tenant, {
				name: 'test',
				version: '1',
				connection_id: legacy,
			});

			const run = (
				await db.with_tenant(tenant, (client) =>
					client.query<{ id: string }>(
						`INSERT INTO runs (tenant_id, connection_id, model_id, instructions)
			VALUES ($1, $2, 'synthetic', 'Test') RETURNING id`,
						[tenant, legacy],
					),
				)
			).rows[0]!.id;

			await expect(
				remove_connection(db, tenant, legacy),
			).rejects.toThrow('Stop active runs');

			// Unrelated live runs do not prevent disconnecting a service.
			const unrelated = await insert_connection(db, tenant, {
				adapter: 'http',
				base_url: 'https://example.test',
				config: { auth: 'none' },
				secret: null,
			});

			await remove_connection(db, tenant, unrelated);
			expect(
				await read_connection(db, tenant, unrelated),
			).toBeUndefined();
			await db.with_tenant(tenant, (client) =>
				client.query(
					"UPDATE runs SET status = 'done' WHERE id = $1",
					[run],
				),
			);
			await remove_connection(db, tenant, legacy);
			expect(
				(
					await owner.query('SELECT id FROM runs WHERE id = $1', [
						run,
					])
				).rowCount,
			).toBe(1);
			expect(
				(
					await owner.query(
						'SELECT connection_id FROM capability_bindings WHERE connection_id = $1',
						[legacy],
					)
				).rowCount,
			).toBe(0);
			await expect(
				db.with_tenant(tenant, (client) =>
					client.query(
						`INSERT INTO runs (tenant_id, connection_id, model_id, instructions) VALUES ($1, $2, 'synthetic', 'Test')`,
						[tenant, legacy],
					),
				),
			).rejects.toThrow('Connection is unavailable.');

			await remove_connection(db, tenant, connection);
			expect(await list_service_connections(db, tenant)).toEqual([]);
			expect(await list_connection_summaries(db, tenant)).toEqual([]);
			expect(
				(
					await owner.query('SELECT id FROM secrets WHERE id = $1', [
						replacement.secret.id,
					])
				).rowCount,
			).toBe(0);
		} finally {
			await db.close();
			await owner.end();
			await server.query(`DROP DATABASE "${name}" WITH (FORCE)`);
			await server.end();
		}
	},
	30_000,
);
