import { retention_defaults } from '@werkerai/domain';
import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { expect } from 'vitest';
import {
	delete_expired_records,
	read_retention_settings,
	update_retention_settings,
} from './retention.ts';
import { pg_test, test_database, test_run } from './testing.ts';

const counts = (rows: { table_name: string; deleted: number }[]) =>
	Object.fromEntries(
		rows.map((row) => [row.table_name, row.deleted]),
	);

/** The number of rows of `table` for `run_id`. */
async function rows_of(
	owner: pg.Pool,
	table: string,
	run_id: string,
) {
	const { rows } = await owner.query<{ n: number }>(
		`SELECT count(*)::int AS n FROM ${table} WHERE run_id = $1`,
		[run_id],
	);

	return rows[0]!.n;
}

/** A run with one row in every table that records it. */
async function run_with_records(
	owner: pg.Pool,
	status: string,
	ended_days_ago: number | null,
) {
	const { workspace_id, run_id } = await test_run(owner, { status });

	if (ended_days_ago !== null)
		await owner.query(
			`UPDATE runs SET finished_at = now() - make_interval(days => $2)
			 WHERE id = $1`,
			[run_id, ended_days_ago],
		);

	await owner.query(
		`INSERT INTO run_events (run_id, workspace_id, kind, text)
		 VALUES ($1, $2, 'log', 'x')`,
		[run_id, workspace_id],
	);
	await owner.query(
		`INSERT INTO observability.run_spans (workspace_id, run_id, conversation_id,
		   span_key, conversation_kind, kind, started_at)
		 VALUES ($2, $1, 'c', 's', 'run', 'turn', now())`,
		[run_id, workspace_id],
	);
	await owner.query(
		`INSERT INTO observability.run_usage (run_id, model, workspace_id)
		 VALUES ($1, 'm', $2)`,
		[run_id, workspace_id],
	);
	await owner.query(
		`INSERT INTO observability.run_totals (run_id, workspace_id, work_id,
		   work_started_at, status)
		 VALUES ($1, $2, $3, now(), $4)`,
		[run_id, workspace_id, randomUUID(), status],
	);
	await owner.query(
		`INSERT INTO run_steps (run_id, "position", workspace_id, name, status)
		 VALUES ($1, 0, $2, 'step', 'done')`,
		[run_id, workspace_id],
	);

	return { workspace_id, run_id };
}

const detail = ['run_events', 'observability.run_spans'];

const kept = [
	'observability.run_usage',
	'observability.run_totals',
	'run_steps',
];

pg_test(
	'retention settings default, change and clear',
	async () => {
		const { db, drop } = await test_database();

		try {
			expect(await read_retention_settings(db)).toEqual(
				retention_defaults,
			);

			await update_retention_settings(db, { keep_audit_days: 7 });
			expect(await read_retention_settings(db)).toEqual({
				...retention_defaults,
				keep_audit_days: 7,
			});

			await update_retention_settings(db, {
				keep_run_detail_days: null,
			});
			expect(await read_retention_settings(db)).toEqual({
				keep_run_detail_days: null,
				keep_audit_days: 7,
				keep_ended_items_days:
					retention_defaults.keep_ended_items_days,
			});

			await expect(
				update_retention_settings(db, { keep_audit_days: 0 }),
			).rejects.toThrow();
		} finally {
			await drop();
		}
	},
	30_000,
);

pg_test(
	'expired run detail goes; recent, running and kept records stay',
	async () => {
		const { owner, db, drop } = await test_database();

		try {
			const old = await run_with_records(owner, 'done', 100);
			const recent = await run_with_records(owner, 'done', 10);
			const running = await run_with_records(owner, 'running', null);

			const result = counts(await delete_expired_records(db));

			expect(result).toMatchObject({ run_events: 1, run_spans: 1 });

			for (const table of detail) {
				expect(await rows_of(owner, table, old.run_id)).toBe(0);
				expect(await rows_of(owner, table, recent.run_id)).toBe(1);
				expect(await rows_of(owner, table, running.run_id)).toBe(1);
			}

			for (const table of kept)
				for (const run of [old, recent, running])
					expect(await rows_of(owner, table, run.run_id)).toBe(1);
		} finally {
			await drop();
		}
	},
	30_000,
);

pg_test(
	'nothing is deleted when the settings are cleared',
	async () => {
		const { owner, db, drop } = await test_database();

		try {
			const old = await run_with_records(owner, 'done', 5000);

			await owner.query(
				`INSERT INTO audit_events (action, source, message, at)
				 VALUES ('run.queued', 'system', 'old', now() - interval '5000 days')`,
			);

			await update_retention_settings(db, {
				keep_run_detail_days: null,
				keep_audit_days: null,
				keep_ended_items_days: null,
			});

			expect(await delete_expired_records(db)).toEqual([]);

			for (const table of detail)
				expect(await rows_of(owner, table, old.run_id)).toBe(1);
			expect(
				(await owner.query('SELECT 1 FROM audit_events')).rowCount,
			).toBe(1);
		} finally {
			await drop();
		}
	},
	30_000,
);

pg_test(
	'old audit events, ended previews and discarded changes go',
	async () => {
		const { owner, db, drop } = await test_database();

		try {
			const { workspace_id } = await test_run(owner);

			for (const [message, days] of [
				['old', 400],
				['recent', 10],
			] as const) {
				const { rows } = await owner.query<{ id: string }>(
					`INSERT INTO audit_events (workspace_id, action, source, message, at)
					 VALUES ($1, 'run.queued', 'system', $2, now() - make_interval(days => $3))
					 RETURNING id`,
					[workspace_id, message, days],
				);

				await owner.query(
					`INSERT INTO audit_event_entities (event_id, workspace_id, entity_type,
					   entity_id, label) VALUES ($1, $2, 'run', $3, 'run')`,
					[rows[0]!.id, workspace_id, message],
				);
			}

			const project_id = (
				await owner.query<{ id: string }>(
					`INSERT INTO projects (workspace_id, name) VALUES ($1, 'p') RETURNING id`,
					[workspace_id],
				)
			).rows[0]!.id;

			for (const days of [60, 5])
				await owner.query(
					`INSERT INTO project_previews (workspace_id, project_id, commit_id,
					   status, expires_at, ended_at)
					 VALUES ($1, $2, 'abc', 'stopped', now(), now() - make_interval(days => $3))`,
					[workspace_id, project_id, days],
				);

			// Still running: never ended, so never expired.
			await owner.query(
				`INSERT INTO project_previews (workspace_id, project_id, commit_id,
				   status, expires_at)
				 VALUES ($1, $2, 'abc', 'running', now())`,
				[workspace_id, project_id],
			);

			const starter_id = (
				await owner.query<{ id: string }>(
					`INSERT INTO factory_starters (workspace_id, name, members)
					 VALUES ($1, 's', '[]') RETURNING id`,
					[workspace_id],
				)
			).rows[0]!.id;

			for (const discarded of ['60 days', '5 days', null])
				await owner.query(
					`INSERT INTO starter_changes (workspace_id, starter_id, request, error,
					   base_updated_at, discarded_at)
					 VALUES ($1, $2, 'r', 'e', now(),
					   CASE WHEN $3::text IS NULL THEN NULL ELSE now() - $3::interval END)`,
					[workspace_id, starter_id, discarded],
				);

			expect(counts(await delete_expired_records(db))).toMatchObject({
				audit_events: 1,
				project_previews: 1,
				starter_changes: 1,
			});

			const left = async (sql: string) =>
				(await owner.query(sql)).rowCount;

			expect(
				(await owner.query('SELECT message FROM audit_events')).rows,
			).toEqual([{ message: 'recent' }]);
			expect(
				(
					await owner.query(
						'SELECT entity_id FROM audit_event_entities',
					)
				).rows,
			).toEqual([{ entity_id: 'recent' }]);
			expect(await left('SELECT 1 FROM project_previews')).toBe(2);
			expect(await left('SELECT 1 FROM starter_changes')).toBe(2);
		} finally {
			await drop();
		}
	},
	30_000,
);
