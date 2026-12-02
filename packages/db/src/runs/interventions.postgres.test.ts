import type { AuditEventInput } from '@werkerai/domain';
import { randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import { insert_audit_event } from '../audit.ts';
import { read_run_interventions } from './interventions.ts';
import { pg_test, test_database } from '../testing.ts';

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

pg_test(
	'interventions count what people did to a run: answers, stops and reruns after a failure',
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

			const [failed, again, clean, scripted] = [
				randomUUID(),
				randomUUID(),
				randomUUID(),
				randomUUID(),
			];

			// A person answered twice, stopped once.
			await insert_audit_event(
				db,
				workspace,
				about(failed, 'run.answered'),
			);
			await insert_audit_event(
				db,
				workspace,
				about(failed, 'run.answered'),
			);
			await insert_audit_event(
				db,
				workspace,
				about(failed, 'run.cancelled'),
			);
			// Starting, archiving and restoring are not interventions.
			await insert_audit_event(
				db,
				workspace,
				about(failed, 'run.queued', {
					data: { from: 'description' },
				}),
			);
			await insert_audit_event(
				db,
				workspace,
				about(failed, 'run.archived'),
			);
			await insert_audit_event(
				db,
				workspace,
				about(failed, 'run.restored'),
			);
			// Run again after it failed: counts for the run that failed.
			await insert_audit_event(
				db,
				workspace,
				rerun(again, failed, 'failed'),
			);
			// Run again after it was done: a new run, not an intervention.
			await insert_audit_event(
				db,
				workspace,
				rerun(clean, again, 'done'),
			);

			// A script or a schedule is not a person.
			await insert_audit_event(
				db,
				workspace,
				about(scripted, 'run.answered', {
					source: 'system',
					actor_user_id: null,
					data: { script: 'eval:generation' },
				}),
			);
			await insert_audit_event(
				db,
				workspace,
				about(scripted, 'run.cancelled', { source: 'system' }),
			);
			// What an agent did in the run is not one either.
			await insert_audit_event(
				db,
				workspace,
				about(failed, 'shell.ran', { source: 'agent' }),
			);

			// Another workspace's events about the same run ID.
			await insert_audit_event(
				db,
				other,
				about(failed, 'run.answered'),
			);

			expect(
				await read_run_interventions(db, workspace, failed),
			).toEqual({ answers: 2, stops: 1, reruns: 1 });
			// The new run of a rerun starts with none.
			expect(
				await read_run_interventions(db, workspace, again),
			).toEqual({
				answers: 0,
				stops: 0,
				reruns: 0,
			});
			expect(
				await read_run_interventions(db, workspace, clean),
			).toEqual({
				answers: 0,
				stops: 0,
				reruns: 0,
			});
			expect(
				await read_run_interventions(db, workspace, scripted),
			).toEqual({ answers: 0, stops: 0, reruns: 0 });
			expect(await read_run_interventions(db, other, failed)).toEqual(
				{
					answers: 1,
					stops: 0,
					reruns: 0,
				},
			);
		} finally {
			await drop();
		}
	},
	60_000,
);
