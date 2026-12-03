import { expect } from 'vitest';
import {
	delete_schedule,
	get_schedule,
	save_schedule,
} from './schedules.ts';
import { pg_test, test_database, test_run } from './testing.ts';

const daily = {
	model_id: 'fixture',
	every: 'day',
	minute: 0,
	hour: 9,
	weekday: 1,
	time_zone: 'Europe/London',
	enabled: true,
} as const;

pg_test(
	"a workflow's and an agent's schedules are found, changed and removed apart",
	async () => {
		const { owner, db, drop } = await test_database();

		try {
			const { workspace_id } = await test_run(owner);

			const id = async (sql: string) =>
				(await owner.query<{ id: string }>(sql, [workspace_id]))
					.rows[0]!.id;

			const workflow = {
				workflow_id: await id(
					"INSERT INTO workflows (workspace_id, name, description) VALUES ($1, 'Daily', '') RETURNING id",
				),
			};

			const agent = {
				agent_id: await id(
					"INSERT INTO agents (workspace_id, name, instructions) VALUES ($1, 'Daily', 'Work.') RETURNING id",
				),
			};

			expect(
				await get_schedule(db, workspace_id, workflow),
			).toBeNull();

			await save_schedule(db, workspace_id, workflow, daily);
			await save_schedule(db, workspace_id, agent, {
				...daily,
				hour: 7,
			});
			await save_schedule(db, workspace_id, workflow, {
				...daily,
				hour: 10,
			});

			expect(
				(await get_schedule(db, workspace_id, workflow))?.hour,
			).toBe(10);
			expect(
				(await get_schedule(db, workspace_id, agent))?.hour,
			).toBe(7);

			expect(await delete_schedule(db, workspace_id, workflow)).toBe(
				true,
			);
			expect(
				await get_schedule(db, workspace_id, workflow),
			).toBeNull();
			expect(
				await get_schedule(db, workspace_id, agent),
			).not.toBeNull();
		} finally {
			await drop();
		}
	},
	30_000,
);
