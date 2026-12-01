import { first_page } from '@werkerai/domain';
import { randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import { get_run, list_runs, list_runs_page } from './run-reads.ts';
import {
	list_step_results,
	load_step_report,
	save_step_report,
} from './run-results.ts';
import { pg_test, test_database } from './testing.ts';

const report = {
	resume: 0,
	name: 'Compare',
	status: 'done' as const,
	summary: 'Compared the pages.',
	reason: null,
	files: [],
};

pg_test(
	'a step’s account is kept with its report, and a run counts its workarounds',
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

			const new_run = async () =>
				(
					await owner.query<{ id: string }>(
						`INSERT INTO runs (workspace_id, connection_id, model_id, instructions)
						 VALUES ($1, $2, 'gpt', 'Compare the pages') RETURNING id`,
						[workspace, connection],
					)
				).rows[0]!.id;

			const worked_around = await new_run();
			const clean = await new_run();

			const account = {
				checked: ['Fetched both pages: 200 each.'],
				assumed: ['Prices are in US dollars.'],
				worked_around: [
					'Search failed; used the cached page.',
					'No shell; compared by hand.',
				],
			};

			await save_step_report(db, workspace, worked_around, {
				...report,
				position: 0,
				account,
			});
			await save_step_report(db, workspace, worked_around, {
				...report,
				position: 1,
				account: {
					checked: [],
					assumed: [],
					worked_around: ['The API was down; used the export.'],
				},
			});
			// A step with no account, and one saved before accounts existed.
			await save_step_report(db, workspace, clean, {
				...report,
				position: 0,
				account: null,
			});
			await save_step_report(db, workspace, clean, {
				...report,
				position: 1,
			});

			expect(
				await load_step_report(db, workspace, worked_around, 0, 0),
			).toMatchObject({ status: 'done', account, paths: [] });
			expect(
				(await load_step_report(db, workspace, clean, 0, 0))?.account,
			).toBeNull();

			const steps = await list_step_results(
				db,
				workspace,
				worked_around,
			);

			expect(steps.map((step) => step.account)).toEqual([
				account,
				{
					checked: [],
					assumed: [],
					worked_around: ['The API was down; used the export.'],
				},
			]);
			expect(
				(await list_step_results(db, workspace, clean)).map(
					(step) => step.account,
				),
			).toEqual([null, null]);

			// Saving a step's report again replaces its account.
			await save_step_report(db, workspace, worked_around, {
				...report,
				position: 1,
				account: null,
			});

			expect(
				(await get_run(db, workspace, worked_around))?.worked_around,
			).toBe(2);
			expect(
				(await get_run(db, workspace, clean))?.worked_around,
			).toBe(0);

			const by_id = (
				runs: readonly { id: string; worked_around?: number }[],
			) =>
				Object.fromEntries(
					runs.map((run) => [run.id, run.worked_around]),
				);

			expect(by_id(await list_runs(db, workspace))).toEqual({
				[worked_around]: 2,
				[clean]: 0,
			});
			expect(
				by_id((await list_runs_page(db, workspace, first_page)).rows),
			).toEqual({ [worked_around]: 2, [clean]: 0 });
		} finally {
			await drop();
		}
	},
	60_000,
);
