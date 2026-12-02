import { randomUUID } from 'node:crypto';
import { expect } from 'vitest';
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
import { pg_test, test_database } from '../testing.ts';

pg_test(
	'schema and workspace-scoped connection lifecycle',
	async () => {
		const { owner, db, drop } = await test_database();

		try {
			const workspace = randomUUID();
			const other = randomUUID();
			await owner.query(
				`INSERT INTO auth.organization (id, name, slug, "createdAt")
			VALUES ($1::uuid, 'One', $1::text, now()), ($2::uuid, 'Two', $2::text, now())`,
				[workspace, other],
			);

			const legacy = (
				await owner.query<{ id: string }>(
					"INSERT INTO connections (workspace_id, adapter) VALUES ($1, 'openai') RETURNING id",
					[workspace],
				)
			).rows[0]!.id;

			expect(
				(await list_connection_summaries(db, workspace))[0],
			).toMatchObject({
				id: legacy,
				name: 'openai',
				config: {},
				checked_at: null,
				check_error: null,
			});

			const old_secret = randomUUID();

			const connection = await insert_connection(db, workspace, {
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
				JSON.stringify(
					await list_connection_summaries(db, workspace),
				),
			).not.toContain('synthetic-ciphertext');
			expect(
				(await list_connection_summaries(db, workspace)).find(
					(row) => row.id === connection,
				)?.capabilities,
			).toEqual([]);
			await save_connection_check(db, workspace, connection, 0, {
				ok: false,
				message: 'Unavailable.',
			});
			expect(
				(await list_connection_summaries(db, workspace)).find(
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

			await update_connection(
				db,
				workspace,
				connection,
				0,
				replacement,
			);
			expect(
				(
					await owner.query('SELECT id FROM secrets WHERE id = $1', [
						old_secret,
					])
				).rowCount,
			).toBe(0);
			await expect(
				update_connection(db, workspace, connection, 0, replacement),
			).rejects.toThrow('changed or was removed');
			await expect(
				save_connection_check(db, workspace, connection, 0, {
					ok: false,
					message: 'Old result.',
				}),
			).rejects.toThrow('changed or was removed');
			expect(
				(await read_connection(db, workspace, connection))?.sealed,
			).toBe('replacement-ciphertext');
			await update_connection(db, workspace, connection, 1, {
				...replacement,
				secret: undefined,
			});
			expect(
				(await read_connection(db, workspace, connection))?.secret_id,
			).toBe(replacement.secret.id);

			await save_connection_models(
				db,
				workspace,
				connection,
				{ model_ids: ['current-model'] },
				2,
			);
			await save_connection_models(
				db,
				workspace,
				connection,
				{ model_ids: ['stale-model'] },
				1,
			);
			expect(
				(await list_connection_models(db, workspace)).find(
					(row) => row.id === connection,
				)?.model_ids,
			).toEqual(['current-model']);

			await upsert_capability_binding(db, workspace, {
				name: 'test',
				version: '1',
				connection_id: legacy,
			});

			const run = (
				await db.with_workspace(workspace, (client) =>
					client.query<{ id: string }>(
						`INSERT INTO runs (workspace_id, connection_id, model_id, instructions)
			VALUES ($1, $2, 'synthetic', 'Test') RETURNING id`,
						[workspace, legacy],
					),
				)
			).rows[0]!.id;

			await expect(
				remove_connection(db, workspace, legacy),
			).rejects.toThrow('Stop active runs');

			// Unrelated live runs do not prevent disconnecting a service.
			const unrelated = await insert_connection(db, workspace, {
				adapter: 'http',
				base_url: 'https://example.test',
				config: { auth: 'none' },
				secret: null,
			});

			await remove_connection(db, workspace, unrelated);
			expect(
				await read_connection(db, workspace, unrelated),
			).toBeUndefined();
			await db.with_workspace(workspace, (client) =>
				client.query(
					"UPDATE runs SET status = 'done' WHERE id = $1",
					[run],
				),
			);
			await remove_connection(db, workspace, legacy);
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
				db.with_workspace(workspace, (client) =>
					client.query(
						`INSERT INTO runs (workspace_id, connection_id, model_id, instructions) VALUES ($1, $2, 'synthetic', 'Test')`,
						[workspace, legacy],
					),
				),
			).rejects.toThrow('Connection is unavailable.');

			await remove_connection(db, workspace, connection);
			expect(await list_service_connections(db, workspace)).toEqual(
				[],
			);
			expect(await list_connection_summaries(db, workspace)).toEqual(
				[],
			);
			expect(
				(
					await owner.query('SELECT id FROM secrets WHERE id = $1', [
						replacement.secret.id,
					])
				).rowCount,
			).toBe(0);
		} finally {
			await drop();
		}
	},
	30_000,
);
