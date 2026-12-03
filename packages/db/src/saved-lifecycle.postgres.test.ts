import { expect } from 'vitest';
import { list_agent_roles } from './agents.ts';
import {
	archived_definitions,
	change_definition,
} from './saved-lifecycle.ts';
import { pg_test, test_database, test_run } from './testing.ts';
import { read_cost_rows } from './totals/costs.ts';

pg_test(
	'retiring a saved agent leaves the run and its $30 in the workspace spend report',
	async () => {
		const { owner, db, drop } = await test_database();

		try {
			const { workspace_id, run_id } = await test_run(owner);
			const other = await test_run(owner);

			const {
				rows: [agent],
			} = await owner.query<{ id: string }>(
				"INSERT INTO agents (workspace_id,name,instructions) VALUES ($1,'Demo','Review') RETURNING id",
				[workspace_id],
			);

			const id = agent!.id;

			const change = (action: 'archive' | 'restore' | 'delete') =>
				change_definition(db, workspace_id, 'agent', id, action);

			await owner.query(
				'UPDATE runs SET agent_id = $1 WHERE id = $2',
				[id, run_id],
			);
			await expect(change('delete')).rejects.toThrow(
				'work in progress',
			);
			await owner.query(
				"UPDATE runs SET status = 'done', finished_at = now() WHERE id = $1",
				[run_id],
			);
			await owner.query(
				`INSERT INTO observability.run_totals (workspace_id, run_id, work_id, work_started_at, agent_id, status, final, model_cost)
		VALUES ($1, $2, $2, now(), $3, 'done', true, 30)`,
				[workspace_id, run_id, id],
			);

			const spend = async () =>
				(await read_cost_rows(db, workspace_id, new Date(0))).total
					.total;

			expect(await spend()).toBe(30);
			expect(
				await change_definition(
					db,
					other.workspace_id,
					'agent',
					id,
					'delete',
				),
			).toBeUndefined();
			await change('archive');
			expect(await list_agent_roles(db, workspace_id)).toEqual([]);
			expect(
				await archived_definitions(db, workspace_id, 'agent'),
			).toEqual([{ id, name: 'Demo' }]);
			await change('restore');
			expect(await list_agent_roles(db, workspace_id)).toHaveLength(
				1,
			);
			await change('delete');
			expect(await list_agent_roles(db, workspace_id)).toEqual([]);
			expect(await spend()).toBe(30);
			expect(
				(
					await owner.query(
						'SELECT agent_id FROM runs WHERE id = $1',
						[run_id],
					)
				).rows,
			).toEqual([{ agent_id: null }]);
		} finally {
			await drop();
		}
	},
);
