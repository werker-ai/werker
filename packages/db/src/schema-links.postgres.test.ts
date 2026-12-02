import { expect } from 'vitest';
import { pg_test, test_database, test_run } from './testing.ts';

pg_test(
	'a run stops being read for totals once its final totals are written',
	async () => {
		const { owner, drop } = await test_database();

		try {
			const { workspace_id, run_id } = await test_run(owner, {
				status: 'done',
			});

			const pending = async () =>
				(
					await owner.query<{ run_id: string }>(
						'SELECT run_id FROM runs_needing_totals(100)',
					)
				).rows.map((row) => row.run_id);

			expect(await pending()).toContain(run_id);

			await owner.query(
				`INSERT INTO observability.run_totals
				   (workspace_id, run_id, work_id, work_started_at, status, final)
				 VALUES ($1, $2, $2, now(), 'done', false)`,
				[workspace_id, run_id],
			);
			// Not final yet: its sandbox may still be running.
			expect(await pending()).toContain(run_id);

			await owner.query(
				'UPDATE observability.run_totals SET final = true WHERE run_id = $1',
				[run_id],
			);
			expect(await pending()).not.toContain(run_id);
			expect(
				(
					await owner.query<{ totals_final: boolean }>(
						'SELECT totals_final FROM runs WHERE id = $1',
						[run_id],
					)
				).rows[0]?.totals_final,
			).toBe(true);
		} finally {
			await drop();
		}
	},
	30_000,
);

pg_test(
	"a row cannot point at another workspace's agent or workflow",
	async () => {
		const { owner, drop } = await test_database();

		try {
			const one = await test_run(owner);
			const other = await test_run(owner);

			const { rows } = await owner.query<{ id: string }>(
				"INSERT INTO agents (workspace_id, name, instructions) VALUES ($1, 'Theirs', 'Work.') RETURNING id",
				[other.workspace_id],
			);

			const theirs = rows[0]!.id;

			await expect(
				owner.query('UPDATE runs SET agent_id = $2 WHERE id = $1', [
					one.run_id,
					theirs,
				]),
			).rejects.toMatchObject({ code: '23503' });

			await owner.query(
				'UPDATE runs SET agent_id = $2 WHERE id = $1',
				[other.run_id, theirs],
			);

			// Deleting the agent clears the link and keeps the run.
			await owner.query('DELETE FROM agents WHERE id = $1', [theirs]);
			expect(
				(
					await owner.query<{ agent_id: string | null }>(
						'SELECT agent_id FROM runs WHERE id = $1',
						[other.run_id],
					)
				).rows[0]?.agent_id,
			).toBeNull();
		} finally {
			await drop();
		}
	},
	30_000,
);
