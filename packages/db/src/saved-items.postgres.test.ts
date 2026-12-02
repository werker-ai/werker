import { randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import { get_run } from './runs/reads.ts';
import { list_saved_items } from './saved-items.ts';
import { pg_test, test_database } from './testing.ts';

pg_test(
	'saved work that runs as it is, and the offers a run waits at',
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

			const agent = await insert(
				"INSERT INTO agents (workspace_id, name, instructions, task) VALUES ($1, 'Haiku', 'Writes.', 'Write a haiku.') RETURNING id",
				[workspace],
			);

			await insert(
				"INSERT INTO agents (workspace_id, name, instructions) VALUES ($1, 'No task', 'Helps.') RETURNING id",
				[workspace],
			);
			await insert(
				"INSERT INTO agents (workspace_id, name, instructions, task) VALUES ($1, 'Theirs', 'Writes.', 'Write.') RETURNING id",
				[other],
			);

			const workflow = await insert(
				"INSERT INTO workflows (workspace_id, name, description) VALUES ($1, 'Bees', 'Facts, then a haiku.') RETURNING id",
				[workspace],
			);

			await owner.query(
				"INSERT INTO workflow_steps (workflow_id, position, workspace_id, name, agent_id, instructions) VALUES ($1, 0, $2, 'Write', $3, 'Write.')",
				[workflow, workspace, agent],
			);
			await insert(
				"INSERT INTO workflows (workspace_id, name, description) VALUES ($1, 'Empty', 'Nothing yet.') RETURNING id",
				[workspace],
			);

			// Workflows with steps and agents with a task; the workspace's own.
			expect(
				(await list_saved_items(db, workspace, 40)).toSorted((a, b) =>
					a.name.localeCompare(b.name),
				),
			).toEqual([
				{
					kind: 'workflow',
					id: workflow,
					name: 'Bees',
					does: 'Facts, then a haiku.',
				},
				{
					kind: 'agent',
					id: agent,
					name: 'Haiku',
					does: 'Write a haiku.',
				},
			]);
			expect(await list_saved_items(db, workspace, 1)).toHaveLength(
				1,
			);

			const offers = [
				{
					kind: 'agent',
					id: agent,
					name: 'Haiku',
					does: 'Write a haiku.',
					probability: 0.93,
				},
			];

			const connection = await insert(
				"INSERT INTO connections (workspace_id, adapter) VALUES ($1, 'openai') RETURNING id",
				[workspace],
			);

			const run = await insert(
				`INSERT INTO runs (workspace_id, connection_id, model_id, instructions, status, pause)
				 VALUES ($1, $2, 'gpt', 'Write a haiku', 'needs_input', $3) RETURNING id`,
				[
					workspace,
					connection,
					JSON.stringify({
						index: -1,
						needs: 'x',
						outputs: [],
						offers,
					}),
				],
			);

			expect((await get_run(db, workspace, run))?.offers).toEqual(
				offers,
			);
		} finally {
			await drop();
		}
	},
	30_000,
);
