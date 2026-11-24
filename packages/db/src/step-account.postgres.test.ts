import { first_page } from '@werkerai/domain';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { expect, test } from 'vitest';
import {
	create_db,
	local_app_url,
	local_owner_url,
} from './client.ts';
import { get_run, list_runs, list_runs_page } from './run-reads.ts';
import {
	list_step_results,
	load_step_report,
	save_step_report,
} from './run-results.ts';

// Opt in against a disposable Postgres server, never the normal
// development DB. The case creates and drops its own database.
const integration =
	process.env.WERKER_CONNECTIONS_PG_TEST === '1' ? test : test.skip;

const port = process.env.WERKER_PG_TEST_PORT ?? '55440';

const schema = readFileSync(
	new URL('../sql/001_schema.sql', import.meta.url),
	'utf8',
);

function database_url(url: string, database: string) {
	const parsed = new URL(url);
	parsed.pathname = `/${database}`;

	return parsed.href;
}

const report = {
	resume: 0,
	name: 'Compare',
	status: 'done' as const,
	summary: 'Compared the pages.',
	reason: null,
	files: [],
};

integration(
	'a step’s account is kept with its report, and a run counts its workarounds',
	async () => {
		const name = `account_${randomUUID().replaceAll('-', '')}`;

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
			await owner.query(
				`INSERT INTO auth.organization (id, name, slug, "createdAt")
				 VALUES ($1::uuid, 'One', $1::text, now())`,
				[tenant],
			);

			const connection = (
				await owner.query<{ id: string }>(
					"INSERT INTO connections (tenant_id, adapter) VALUES ($1, 'openai') RETURNING id",
					[tenant],
				)
			).rows[0]!.id;

			const new_run = async () =>
				(
					await owner.query<{ id: string }>(
						`INSERT INTO runs (tenant_id, connection_id, model_id, instructions)
						 VALUES ($1, $2, 'gpt', 'Compare the pages') RETURNING id`,
						[tenant, connection],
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

			await save_step_report(db, tenant, worked_around, {
				...report,
				position: 0,
				account,
			});
			await save_step_report(db, tenant, worked_around, {
				...report,
				position: 1,
				account: {
					checked: [],
					assumed: [],
					worked_around: ['The API was down; used the export.'],
				},
			});
			// A step with no account, and one saved before accounts existed.
			await save_step_report(db, tenant, clean, {
				...report,
				position: 0,
				account: null,
			});
			await save_step_report(db, tenant, clean, {
				...report,
				position: 1,
			});

			expect(
				await load_step_report(db, tenant, worked_around, 0, 0),
			).toMatchObject({ status: 'done', account, paths: [] });
			expect(
				(await load_step_report(db, tenant, clean, 0, 0))?.account,
			).toBeNull();

			const steps = await list_step_results(
				db,
				tenant,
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
				(await list_step_results(db, tenant, clean)).map(
					(step) => step.account,
				),
			).toEqual([null, null]);

			// Saving a step's report again replaces its account.
			await save_step_report(db, tenant, worked_around, {
				...report,
				position: 1,
				account: null,
			});

			expect(
				(await get_run(db, tenant, worked_around))?.worked_around,
			).toBe(2);
			expect((await get_run(db, tenant, clean))?.worked_around).toBe(
				0,
			);

			const by_id = (
				runs: readonly { id: string; worked_around?: number }[],
			) =>
				Object.fromEntries(
					runs.map((run) => [run.id, run.worked_around]),
				);

			expect(by_id(await list_runs(db, tenant))).toEqual({
				[worked_around]: 2,
				[clean]: 0,
			});
			expect(
				by_id((await list_runs_page(db, tenant, first_page)).rows),
			).toEqual({ [worked_around]: 2, [clean]: 0 });
		} finally {
			await db.close();
			await owner.end();
			await server.query(`DROP DATABASE "${name}" WITH (FORCE)`);
			await server.end();
		}
	},
	60_000,
);
