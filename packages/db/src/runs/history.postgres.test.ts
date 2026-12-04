import { expect } from 'vitest';
import {
	read_usage_overview,
	save_run_usage,
} from '../observability/usage.ts';
import { pg_test, test_database, test_run } from '../testing.ts';
import { read_run_events } from './reads.ts';

const spent = (cost: number) => [
	{
		model: 'fixture',
		input_tokens: 100,
		output_tokens: 10,
		cache_read_tokens: 0,
		cache_write_tokens: 0,
		cost,
	},
];

pg_test(
	'the usage overview counts only the last 30 days of runs',
	async () => {
		const { owner, db, drop } = await test_database();

		try {
			const recent = await test_run(owner);
			const { workspace_id } = recent;

			const { rows } = await owner.query<{ id: string }>(
				`INSERT INTO runs (workspace_id, connection_id, model_id, instructions, queued_at)
				 SELECT workspace_id, connection_id, model_id, 'Old', now() - interval '40 days'
				 FROM runs WHERE id = $1 RETURNING id`,
				[recent.run_id],
			);

			await save_run_usage(
				db,
				workspace_id,
				recent.run_id,
				spent(0.5),
			);
			await save_run_usage(db, workspace_id, rows[0]!.id, spent(2));

			const { days, day_costs } = await read_usage_overview(
				db,
				workspace_id,
				'UTC',
			);

			expect(days).toHaveLength(30);
			expect(days.reduce((sum, day) => sum + day.runs, 0)).toBe(1);
			expect(
				days.reduce((sum, day) => sum + day.cost, 0),
			).toBeCloseTo(0.5);
			// Only the recent run's model, on the day it was queued.
			expect(day_costs).toEqual([
				{
					date: days.findLast((day) => day.runs > 0)?.date,
					model: 'fixture',
					cost: 0.5,
				},
			]);
		} finally {
			await drop();
		}
	},
	30_000,
);

pg_test(
	'run event ids past the range of an int are read whole',
	async () => {
		const { owner, db, drop } = await test_database();

		try {
			const { workspace_id, run_id } = await test_run(owner);
			const big = 3_000_000_000;

			await owner.query(
				`INSERT INTO run_events (id, run_id, workspace_id, kind, text)
				 VALUES ($1, $2, $3, 'status', 'claimed'),
				        ($4, $2, $3, 'step-live', 'obsolete')`,
				[big, run_id, workspace_id, big + 1],
			);

			const { events } = await read_run_events(
				db,
				workspace_id,
				run_id,
				big - 1,
			);

			expect(events.map((event) => event.id)).toEqual([big]);
		} finally {
			await drop();
		}
	},
	30_000,
);
