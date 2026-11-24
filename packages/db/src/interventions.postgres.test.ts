import type { AuditEventInput } from '@werkerai/domain';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { expect, test } from 'vitest';
import { insert_audit_event } from './audit.ts';
import {
	create_db,
	local_app_url,
	local_owner_url,
} from './client.ts';
import { read_run_interventions } from './interventions.ts';
import { read_spend } from './spend.ts';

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

/** An event about a run, by a person unless `change` says otherwise. */
const about = (
	run: string,
	action: AuditEventInput['action'],
	change: Partial<AuditEventInput> = {},
): AuditEventInput => ({
	action,
	source: 'user',
	actor_user_id: randomUUID(),
	actor_label: 'me@example.com',
	message: action,
	entities: [{ type: 'run', id: run, label: 'run', role: 'primary' }],
	...change,
});

/** A person running `of` again as `run`, as the web app records it. */
const rerun = (run: string, of: string, status: string) =>
	about(run, 'run.queued', {
		entities: [
			{ type: 'run', id: run, label: 'run', role: 'primary' },
			{ type: 'run', id: of, label: 'run', role: 'related' },
		],
		data: { from: 'rerun', rerun_of: of, rerun_status: status },
	});

integration(
	'interventions count what people did to a run: answers, stops and reruns after a failure',
	async () => {
		const name = `interventions_${randomUUID().replaceAll('-', '')}`;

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
			const other = randomUUID();
			await owner.query(
				`INSERT INTO auth.organization (id, name, slug, "createdAt")
				 VALUES ($1::uuid, 'One', $1::text, now()), ($2::uuid, 'Two', $2::text, now())`,
				[tenant, other],
			);

			const [failed, again, clean, scripted] = [
				randomUUID(),
				randomUUID(),
				randomUUID(),
				randomUUID(),
			];

			// A person answered twice, stopped once.
			await insert_audit_event(
				db,
				tenant,
				about(failed, 'run.answered'),
			);
			await insert_audit_event(
				db,
				tenant,
				about(failed, 'run.answered'),
			);
			await insert_audit_event(
				db,
				tenant,
				about(failed, 'run.cancelled'),
			);
			// Starting, archiving and restoring are not interventions.
			await insert_audit_event(
				db,
				tenant,
				about(failed, 'run.queued', {
					data: { from: 'description' },
				}),
			);
			await insert_audit_event(
				db,
				tenant,
				about(failed, 'run.archived'),
			);
			await insert_audit_event(
				db,
				tenant,
				about(failed, 'run.restored'),
			);
			// Run again after it failed: counts for the run that failed.
			await insert_audit_event(
				db,
				tenant,
				rerun(again, failed, 'failed'),
			);
			// Run again after it was done: a new run, not an intervention.
			await insert_audit_event(
				db,
				tenant,
				rerun(clean, again, 'done'),
			);

			// A script or a schedule is not a person.
			await insert_audit_event(
				db,
				tenant,
				about(scripted, 'run.answered', {
					source: 'system',
					actor_user_id: null,
					data: { script: 'eval:generation' },
				}),
			);
			await insert_audit_event(
				db,
				tenant,
				about(scripted, 'run.cancelled', { source: 'system' }),
			);
			// What an agent did in the run is not one either.
			await insert_audit_event(
				db,
				tenant,
				about(failed, 'shell.ran', { source: 'agent' }),
			);

			// Another tenant's events about the same run ID.
			await insert_audit_event(
				db,
				other,
				about(failed, 'run.answered'),
			);

			expect(
				await read_run_interventions(db, tenant, failed),
			).toEqual({ answers: 2, stops: 1, reruns: 1 });
			// The new run of a rerun starts with none.
			expect(await read_run_interventions(db, tenant, again)).toEqual(
				{
					answers: 0,
					stops: 0,
					reruns: 0,
				},
			);
			expect(await read_run_interventions(db, tenant, clean)).toEqual(
				{
					answers: 0,
					stops: 0,
					reruns: 0,
				},
			);
			expect(
				await read_run_interventions(db, tenant, scripted),
			).toEqual({ answers: 0, stops: 0, reruns: 0 });
			expect(await read_run_interventions(db, other, failed)).toEqual(
				{
					answers: 1,
					stops: 0,
					reruns: 0,
				},
			);

			// Roll-ups read every run with one since a time.
			const spend = await read_spend(
				db,
				tenant,
				new Date(Date.now() - 60_000),
			);

			expect(spend.interventions).toEqual([
				{ run_id: failed, answers: 2, stops: 1, reruns: 1 },
			]);
			expect(
				(await read_spend(db, tenant, new Date(Date.now() + 60_000)))
					.interventions,
			).toEqual([]);
		} finally {
			await db.close();
			await owner.end();
			await server.query(`DROP DATABASE "${name}" WITH (FORCE)`);
			await server.end();
		}
	},
	60_000,
);
