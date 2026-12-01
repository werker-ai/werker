import { randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import {
	insert_audit_event,
	list_audit_events,
	list_instance_audit_events,
	read_sandbox_time,
	record_audit_event,
} from './audit.ts';
import { pg_test, test_database } from './testing.ts';

pg_test(
	'audit events are per workspace, append-only and add up sandbox time',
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

			const run = randomUUID();
			const user = randomUUID();

			const sandbox = {
				type: 'sandbox',
				id: 'werker-run-1',
				label: 'werker-run-1',
				role: 'primary',
			} as const;

			const run_entity = {
				type: 'run',
				id: run,
				label: 'run',
			} as const;

			await insert_audit_event(db, workspace, {
				action: 'connection.saved',
				source: 'user',
				actor_user_id: user,
				actor_label: 'me@example.com',
				message: 'Connected OpenAI.',
				entities: [
					{
						type: 'connection',
						id: 'c1',
						label: 'OpenAI',
						role: 'primary',
					},
				],
				data: { adapter: 'openai' },
			});

			for (const action of [
				'sandbox.created',
				'sandbox.stopped',
				'sandbox.started',
				'sandbox.deleted',
			] as const) {
				await insert_audit_event(db, workspace, {
					action,
					source: 'system',
					message: action,
					entities: [sandbox, run_entity],
					data: { adapter: 'daytona' },
				});
			}

			// Spread the four marks: 60 s running, 100 s stopped, 30 s running.
			await owner.query(
				`UPDATE audit_events SET at = now() - make_interval(secs => CASE action
				   WHEN 'sandbox.created' THEN 190 WHEN 'sandbox.stopped' THEN 130
				   WHEN 'sandbox.started' THEN 30 ELSE 0 END)
				 WHERE action LIKE 'sandbox.%'`,
			);

			await insert_audit_event(db, other, {
				action: 'run.queued',
				source: 'user',
				message: 'Another workspace.',
				entities: [],
			});

			const events = await list_audit_events(db, workspace);

			expect(events).toHaveLength(5);
			expect(
				events.every((event) => event.workspace_id === workspace),
			).toBe(true);
			expect(
				events.find((event) => event.action === 'connection.saved'),
			).toMatchObject({
				action: 'connection.saved',
				actor_label: 'me@example.com',
				data: { adapter: 'openai' },
				entities: [
					{
						type: 'connection',
						id: 'c1',
						label: 'OpenAI',
						role: 'primary',
					},
				],
			});

			expect(
				(
					await list_audit_events(db, workspace, { group: 'sandbox' })
				).map((event) => event.action),
			).toEqual([
				'sandbox.deleted',
				'sandbox.started',
				'sandbox.stopped',
				'sandbox.created',
			]);
			expect(
				await list_audit_events(db, workspace, {
					entity: { type: 'run', id: run },
				}),
			).toHaveLength(4);

			// The next page starts after the event it is given.
			const page = await list_audit_events(db, workspace, {
				limit: 2,
			});

			expect(
				(
					await list_audit_events(db, workspace, {
						before: page[1]?.id,
						limit: 2,
					})
				).map((event) => event.id),
			).toEqual(events.slice(2, 4).map((event) => event.id));

			const [time] = await read_sandbox_time(
				db,
				workspace,
				new Date(Date.now() - 3_600_000),
			);

			expect(time).toMatchObject({
				run_id: run,
				sandbox: 'werker-run-1',
				adapter: 'daytona',
			});
			expect(Math.round(time?.running_seconds ?? 0)).toBe(90);

			// Append-only: the app role cannot change or delete an event.
			await expect(
				db.with_workspace(workspace, (client) =>
					client.query("UPDATE audit_events SET message = 'x'"),
				),
			).rejects.toThrow(/permission denied/);
			await expect(
				db.with_workspace(workspace, (client) =>
					client.query('DELETE FROM audit_events'),
				),
			).rejects.toThrow(/permission denied/);

			// Instance events belong to no workspace and no workspace lists
			// them.
			await record_audit_event(db, null, {
				action: 'instance.settings_changed',
				source: 'user',
				actor_user_id: user,
				actor_label: 'me@example.com',
				message: 'Changed the instance settings.',
				entities: [
					{
						type: 'instance',
						id: 'instance',
						label: 'Instance',
						role: 'primary',
					},
				],
				data: { sandbox_adapter: 'daytona' },
			});

			expect(await list_instance_audit_events(db)).toMatchObject([
				{
					workspace_id: null,
					action: 'instance.settings_changed',
					data: { sandbox_adapter: 'daytona' },
					entities: [{ type: 'instance', id: 'instance' }],
				},
			]);
			expect(await list_audit_events(db, workspace)).toHaveLength(5);

			// A log that cannot be written is reported, never thrown.
			await expect(
				record_audit_event(db, randomUUID(), {
					action: 'run.queued',
					source: 'user',
					message: 'No such workspace.',
					entities: [],
				}),
			).resolves.toBeUndefined();
		} finally {
			await drop();
		}
	},
	30_000,
);
