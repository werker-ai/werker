import { randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import {
	delete_project,
	finish_project_removal,
	list_project_removals,
} from './project-removals.ts';
import { get_project } from './projects.ts';
import { pg_test, test_database } from './testing.ts';

pg_test(
	'deleting a project queues its folder, and is refused while it is in use',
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

			const insert = async (sql: string, values: unknown[]) =>
				(await owner.query<{ id: string }>(sql, values)).rows[0]!.id;

			const connection = await insert(
				"INSERT INTO connections (workspace_id, adapter) VALUES ($1, 'openai') RETURNING id",
				[workspace],
			);

			const workflow = await insert(
				"INSERT INTO workflows (workspace_id, name, description) VALUES ($1, 'Bees', 'Facts.') RETURNING id",
				[workspace],
			);

			const project = (workflow_id: string | null = null) =>
				insert(
					'INSERT INTO projects (workspace_id, name, workflow_id) VALUES ($1, $2, $3) RETURNING id',
					[workspace, 'Bees', workflow_id],
				);

			const run = (
				status: string,
				fields: { project_id?: string; workflow_id?: string } = {},
			) =>
				insert(
					`INSERT INTO runs (workspace_id, connection_id, model_id, instructions, status, project_id, workflow_id)
					 VALUES ($1, $2, 'gpt', 'Make it', $3, $4, $5) RETURNING id`,
					[
						workspace,
						connection,
						status,
						fields.project_id ?? null,
						fields.workflow_id ?? null,
					],
				);

			// A project goes, its folder is queued, and a finished run stays.
			const plain = await project();
			const finished = await run('done', { project_id: plain });

			expect(await delete_project(db, other, plain)).toBeUndefined();
			expect(await get_project(db, workspace, plain)).toBeDefined();
			expect(await delete_project(db, workspace, plain)).toBe('Bees');
			expect(await get_project(db, workspace, plain)).toBeUndefined();
			expect(
				(
					await owner.query<{ project_id: string | null }>(
						'SELECT project_id FROM runs WHERE id = $1',
						[finished],
					)
				).rows[0]?.project_id,
			).toBeNull();
			expect(await list_project_removals(db)).toEqual([
				{ workspace_id: workspace, project_id: plain },
			]);

			// Another workspace cannot clear the row; its own can.
			await finish_project_removal(db, {
				workspace_id: other,
				project_id: plain,
			});
			expect(await list_project_removals(db)).toHaveLength(1);
			await finish_project_removal(db, {
				workspace_id: workspace,
				project_id: plain,
			});
			expect(await list_project_removals(db)).toEqual([]);

			// A run working in it, picked or through its workflow, refuses.
			const picked = await project();
			const picking = await run('running', { project_id: picked });

			await expect(
				delete_project(db, workspace, picked),
			).rejects.toThrow(/run is working/);
			await owner.query(
				"UPDATE runs SET status = 'done' WHERE id = $1",
				[picking],
			);

			const owned = await project(workflow);
			const working = await run('queued', { workflow_id: workflow });

			await expect(
				delete_project(db, workspace, owned),
			).rejects.toThrow(/run is working/);
			await owner.query(
				"UPDATE runs SET status = 'done' WHERE id = $1",
				[working],
			);

			// A preview that has or is getting a sandbox refuses.
			const preview = await insert(
				`INSERT INTO project_previews (workspace_id, project_id, commit_id, expires_at)
				 VALUES ($1, $2, 'abc', now() + interval '1 hour') RETURNING id`,
				[workspace, owned],
			);

			await expect(
				delete_project(db, workspace, owned),
			).rejects.toThrow(/preview/);
			expect(await list_project_removals(db)).toEqual([]);
			await owner.query(
				"UPDATE project_previews SET status = 'stopped' WHERE id = $1",
				[preview],
			);
			expect(await delete_project(db, workspace, owned)).toBe('Bees');
			expect(await list_project_removals(db)).toEqual([
				{ workspace_id: workspace, project_id: owned },
			]);
		} finally {
			await drop();
		}
	},
	30_000,
);
