import { randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import { read_run_usage_total } from './spend.ts';
import { pg_test, test_database } from '../testing.ts';
import {
	add_run_usage,
	list_run_usage,
	save_run_usage,
} from './usage.ts';

const spent = (model: string, input: number, cost: number) => ({
	model,
	input_tokens: input,
	output_tokens: 10,
	cache_read_tokens: 0,
	cache_write_tokens: 0,
	cost,
});

pg_test(
	"a run's session total never replaces calls made outside it",
	async () => {
		const { owner, db, drop } = await test_database();

		try {
			const workspace = randomUUID();
			await owner.query(
				`INSERT INTO auth.organization (id, name, slug, "createdAt")
				 VALUES ($1::uuid, 'One', $1::text, now())`,
				[workspace],
			);

			const connection = (
				await owner.query<{ id: string }>(
					"INSERT INTO connections (workspace_id, adapter) VALUES ($1, 'openai') RETURNING id",
					[workspace],
				)
			).rows[0]!.id;

			const run = (
				await owner.query<{ id: string }>(
					`INSERT INTO runs (workspace_id, connection_id, model_id, instructions)
					 VALUES ($1, $2, 'gpt', 'Rank the rows') RETURNING id`,
					[workspace, connection],
				)
			).rows[0]!.id;

			// The read-along check, before the session starts.
			await add_run_usage(db, workspace, run, [
				spent('typesafe/jev', 100, 0.001),
			]);
			// The agent calls tools.classify: the session total has the
			// same classifier model, written at a step's end and again at
			// the run's.
			await save_run_usage(db, workspace, run, [
				spent('openai/gpt', 1000, 0.05),
				spent('typesafe/jev', 300, 0.003),
			]);
			await save_run_usage(db, workspace, run, [
				spent('openai/gpt', 2000, 0.1),
				spent('typesafe/jev', 500, 0.005),
			]);
			// The outcome label after the run.
			await add_run_usage(db, workspace, run, [
				spent('typesafe/jev', 50, 0.0005),
			]);

			expect(await list_run_usage(db, workspace, run)).toEqual([
				spent('openai/gpt', 2000, 0.1),
				{
					...spent('typesafe/jev', 650, 0.0065),
					output_tokens: 30,
				},
			]);
			expect(await read_run_usage_total(db, workspace, run)).toEqual({
				cost: 0.1065,
				tokens: 2000 + 10 + 650 + 30,
			});
		} finally {
			await drop();
		}
	},
	30_000,
);
