import pg from 'pg';
import { expect, test } from 'vitest';
import {
	create_db,
	local_app_url,
	local_owner_url,
} from './client.ts';
import { request_factory_delegation } from './factory-delegations.ts';
import {
	answer_run,
	cancel_run,
	claim_next_run,
	finish_run,
	insert_run,
	pause_run,
	renew_run_lease,
} from './runs.ts';

// Opt in only against an isolated, freshly migrated disposable database on this port.
const integration =
	process.env.WERKER_FACTORY_PG_TEST === '1' ? test : test.skip;

integration(
	'reclaimed attempts do not execute or block on stale delegations',
	async () => {
		const owner = new pg.Pool({
			connectionString: local_owner_url('55439'),
		});

		const db = create_db(local_app_url('55439'));

		try {
			const tenant = (
				await owner.query<{ id: string }>(
					'INSERT INTO auth.organization (name, slug, "createdAt") VALUES (\'Test\', gen_random_uuid()::text, now()) RETURNING id',
				)
			).rows[0]!.id;

			const connection = (
				await owner.query<{ id: string }>(
					"INSERT INTO connections (tenant_id, adapter) VALUES ($1, 'test') RETURNING id",
					[tenant],
				)
			).rows[0]!.id;

			const factory = (
				await owner.query<{ id: string }>(
					"INSERT INTO factories (tenant_id, name) VALUES ($1, 'Test') RETURNING id",
					[tenant],
				)
			).rows[0]!.id;

			const thread = (
				await owner.query<{ id: string }>(
					"INSERT INTO factory_threads (tenant_id, factory_id, subject) VALUES ($1, $2, 'Test') RETURNING id",
					[tenant, factory],
				)
			).rows[0]!.id;

			const lead = (
				await owner.query<{ id: string }>(
					"INSERT INTO agents (tenant_id, name, instructions) VALUES ($1, 'Lead', 'Lead') RETURNING id",
					[tenant],
				)
			).rows[0]!.id;

			const member = (
				await owner.query<{ id: string }>(
					"INSERT INTO agents (tenant_id, name, instructions) VALUES ($1, 'Member', 'Member') RETURNING id",
					[tenant],
				)
			).rows[0]!.id;

			await owner.query(
				"INSERT INTO factory_members (tenant_id, factory_id, agent_id, role, responsibilities, model_id) VALUES ($1,$2,$3,'lead','Lead','model'), ($1,$2,$4,'member','Member','model')",
				[tenant, factory, lead, member],
			);

			const run = (
				await owner.query<{ id: string }>(
					"INSERT INTO runs (tenant_id, connection_id, model_id, instructions, agent_id) VALUES ($1,$2,'model','Test',$3) RETURNING id",
					[tenant, connection, lead],
				)
			).rows[0]!.id;

			await owner.query(
				"INSERT INTO factory_messages (tenant_id, factory_id, thread_id, author, kind, recipient_agent_id, content, run_id) VALUES ($1,$2,$3,'user','request',$4,'Test',$5)",
				[tenant, factory, thread, lead, run],
			);
			const first = await claim_next_run(db, '1 minute');
			expect(first?.run_id).toBe(run);

			const input = {
				agent_id: member,
				task: 'Old task',
				model_id: 'model',
				connection_id: connection,
			};

			await request_factory_delegation(db, tenant, run, 1, input);
			await expect(
				insert_run(db, tenant, {
					connection_id: connection,
					model_id: 'model',
					instructions: 'Standalone',
					workflow: null,
					agent_id: member,
				}),
			).rejects.toThrow(
				'Factory members must be launched from their factory.',
			);
			await owner.query(
				"UPDATE runs SET lease_until = now() - interval '1 second' WHERE id = $1",
				[run],
			);

			// Expiry itself fences the old attempt, even before another worker claims it.
			const expired = await Promise.all([
				renew_run_lease(db, tenant, run, '1 minute', 1),
				finish_run(
					db,
					tenant,
					run,
					{ status: 'done', result: 'stale', error: null },
					1,
				),
				pause_run(
					db,
					tenant,
					run,
					{ index: 0, needs: 'stale', outputs: [] },
					1,
				),
				request_factory_delegation(db, tenant, run, 1, input).then(
					() => false,
					() => true,
				),
			]);

			expect(expired[0]).toBe(false);
			expect(expired[1].rowCount).toBe(0);
			expect(expired[2].rowCount).toBe(0);
			expect(expired[3]).toBe(true);
			const recovered = await claim_next_run(db, '1 minute');
			expect(recovered?.run_id).toBe(run);
			await expect(
				request_factory_delegation(db, tenant, run, 1, input),
			).rejects.toThrow('no longer active');
			// Competing lead turns race for the same specialist while the stale
			// reservation's recovered lead is still running.
			const competitors: string[] = [];

			for (let i = 0; i < 2; i++) {
				const other = (
					await owner.query<{ id: string }>(
						"INSERT INTO runs (tenant_id, connection_id, model_id, instructions, agent_id, status, attempts, lease_until) VALUES ($1,$2,'model','Test',$3,'running',1, now() + interval '1 minute') RETURNING id",
						[tenant, connection, lead],
					)
				).rows[0]!.id;

				await owner.query(
					"INSERT INTO factory_messages (tenant_id, factory_id, thread_id, author, kind, recipient_agent_id, content, run_id) VALUES ($1,$2,$3,'user','request',$4,'Test',$5)",
					[tenant, factory, thread, lead, other],
				);
				competitors.push(other);
			}

			const races = await Promise.allSettled(
				competitors.map((id) =>
					request_factory_delegation(db, tenant, id, 1, input),
				),
			);

			expect(
				races.filter((result) => result.status === 'fulfilled'),
			).toHaveLength(1);
			expect(
				races.filter((result) => result.status === 'rejected'),
			).toHaveLength(1);
			await finish_run(
				db,
				tenant,
				run,
				{
					status: 'done',
					result: 'Recovered without delegation',
					error: null,
				},
				2,
			);

			expect(await cancel_run(db, tenant, competitors[0]!)).toBe(
				true,
			);

			const stale = await owner.query(
				'SELECT specialist_run_id FROM factory_delegations WHERE lead_run_id = $1',
				[run],
			);

			expect(stale.rows[0].specialist_run_id).toBeNull();
			await cancel_run(db, tenant, competitors[1]!);

			const paused = (
				await owner.query<{ id: string }>(
					"INSERT INTO runs (tenant_id, connection_id, model_id, instructions, agent_id, status, attempts, lease_until) VALUES ($1,$2,'model','Test',$3,'running',1,now() + interval '1 minute') RETURNING id",
					[tenant, connection, lead],
				)
			).rows[0]!.id;

			await owner.query(
				"INSERT INTO factory_messages (tenant_id, factory_id, thread_id, author, kind, recipient_agent_id, content, run_id) VALUES ($1,$2,$3,'user','request',$4,'Test',$5)",
				[tenant, factory, thread, lead, paused],
			);
			await request_factory_delegation(db, tenant, paused, 1, input);
			expect(
				(
					await pause_run(
						db,
						tenant,
						paused,
						{ index: 0, needs: 'Question', outputs: [] },
						1,
					)
				).rowCount,
			).toBe(1);

			const answers = await Promise.all([
				answer_run(db, tenant, paused, 'first', 0),
				answer_run(db, tenant, paused, 'duplicate', 0),
			]);

			expect(answers.filter(Boolean)).toHaveLength(1);
			await expect(
				insert_run(db, tenant, {
					connection_id: connection,
					model_id: 'model',
					instructions: 'Standalone',
					workflow: null,
					agent_id: member,
				}),
			).rejects.toThrow(
				'Factory members must be launched from their factory.',
			);
			expect((await claim_next_run(db, '1 minute'))?.run_id).toBe(
				paused,
			);
			await request_factory_delegation(db, tenant, paused, 2, input);
			await expect(
				request_factory_delegation(db, tenant, paused, 2, {
					...input,
					task: 'Different',
				}),
			).rejects.toThrow('already delegated');
			await owner.query(
				"UPDATE runs SET lease_until = now() - interval '1 second' WHERE id = $1",
				[paused],
			);
			await expect(
				insert_run(db, tenant, {
					connection_id: connection,
					model_id: 'model',
					instructions: 'Standalone',
					workflow: null,
					agent_id: member,
				}),
			).rejects.toThrow(
				'Factory members must be launched from their factory.',
			);
			expect((await claim_next_run(db, '1 minute'))?.run_id).toBe(
				paused,
			);
			await expect(
				request_factory_delegation(db, tenant, paused, 3, {
					...input,
					task: 'Different',
				}),
			).rejects.toThrow('already delegated');
			expect(
				(
					await finish_run(
						db,
						tenant,
						paused,
						{ status: 'done', result: 'Delegated', error: null },
						3,
					)
				).rowCount,
			).toBe(1);
			expect(
				(
					await owner.query(
						'SELECT specialist_run_id FROM factory_delegations WHERE lead_run_id = $1',
						[paused],
					)
				).rows[0].specialist_run_id,
			).not.toBeNull();
			expect(
				(
					await owner.query(
						'SELECT count(*)::int AS n FROM runs WHERE agent_id = $1',
						[member],
					)
				).rows[0].n,
			).toBe(1);
		} finally {
			await db.close();
			await owner.end();
		}
	},
);
