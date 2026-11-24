import assert from 'node:assert/strict';
import pg from 'pg';
import {
	create_db,
	local_app_url,
	local_owner_url,
	type Db,
} from '../client.ts';
import {
	archive_factory_thread,
	insert_factory_thread,
	list_factory_messages,
} from '../factories.ts';
import { enqueue_factory_message } from '../factory-rooms.ts';
import { get_agent, save_generated_workflow } from '../index.ts';
import {
	answer_run,
	cancel_run,
	finish_run,
	insert_run,
	pause_run,
	renew_run_lease,
} from '../runs.ts';
import { get_run, list_decisions } from '../run-reads.ts';

// Checks that the app role only sees its tenant's rows.
const port = process.env.POSTGRES_PORT;

const owner = new pg.Pool({
	connectionString:
		process.env.WERKER_OWNER_DATABASE_URL ?? local_owner_url(port),
});

const { rows: tenants } = await owner.query<{
	id: string;
	name: string;
}>(
	`SELECT id, slug AS name FROM auth.organization
	 WHERE slug IN ('tenant-a', 'tenant-b') ORDER BY slug`,
);

const { rows: counts } = await owner.query<{
	tenant_id: string;
	count: string;
}>('SELECT tenant_id, count(*) FROM runs GROUP BY tenant_id');

const { rows: connections } = await owner.query<{
	id: string;
	tenant_id: string;
	secret_id: string | null;
}>('SELECT id, tenant_id, secret_id FROM connections');

await owner.end();

assert.equal(
	tenants.length,
	2,
	'add tenant-a and tenant-b with pnpm add-user',
);

const [a, b] = tenants;

const total_for = (id: string) =>
	Number(counts.find((row) => row.tenant_id === id)?.count ?? 0);

const app = create_db(
	process.env.WERKER_DATABASE_URL ?? local_app_url(port),
);

const unscoped = await app.query('SELECT id FROM runs');

assert.equal(unscoped.rowCount, 0, 'no tenant set: no rows');

for (const tenant of [a, b]) {
	await app.with_tenant(tenant.id, async (client) => {
		const { rows } = await client.query<{ tenant_id: string }>(
			'SELECT tenant_id FROM runs',
		);

		assert.equal(rows.length, total_for(tenant.id));
		assert.ok(rows.every((row) => row.tenant_id === tenant.id));
		console.log(`${tenant.name} sees ${rows.length} of its own runs`);
	});
}

const a_connection = connections.find(
	(row) => row.tenant_id === a.id,
);

assert.ok(a_connection, 'tenant-a has a connection');

const b_sees_a_connection = await app.with_tenant(b.id, (client) =>
	client.query('SELECT id FROM connections WHERE id = $1', [
		a_connection.id,
	]),
);

assert.equal(
	b_sees_a_connection.rowCount,
	0,
	"b cannot read a's connection",
);

console.log("tenant-b cannot read tenant-a's connection");

if (a_connection.secret_id) {
	const b_sees_a_secret = await app.with_tenant(b.id, (client) =>
		client.query('SELECT id FROM secrets WHERE id = $1', [
			a_connection.secret_id,
		]),
	);

	assert.equal(
		b_sees_a_secret.rowCount,
		0,
		"b cannot read a's secret",
	);
	console.log("tenant-b cannot read tenant-a's secret");

	const a_sees_own_secret = await app.with_tenant(a.id, (client) =>
		client.query<{ sealed: string }>(
			'SELECT sealed FROM secrets WHERE id = $1',
			[a_connection.secret_id],
		),
	);

	assert.ok(
		a_sees_own_secret.rows[0]?.sealed.startsWith('v1:'),
		'a reads its own secret, stored sealed',
	);
	console.log('tenant-a reads its own secret, stored sealed');
}

await assert.rejects(
	app.with_tenant(b.id, (client) =>
		client.query(
			`INSERT INTO runs (tenant_id, connection_id, model_id, instructions)
			 VALUES ($1, $2, 'x', 'x')`,
			[a.id, a_connection.id],
		),
	),
	/row-level security/,
	'inserting a row for another tenant is refused',
);

console.log('cross-tenant insert refused');

await assert.rejects(
	app.with_tenant(b.id, (client) =>
		client.query(
			`INSERT INTO agents (tenant_id, name, instructions)
			 VALUES ($1, 'x', 'x')`,
			[a.id],
		),
	),
	/row-level security/,
	'inserting an agent for another tenant is refused',
);

for (const table of ['agents', 'workflows', 'workflow_steps']) {
	const { rows } = await app.with_tenant(b.id, (client) =>
		client.query<{ tenant_id: string }>(
			`SELECT tenant_id FROM ${table}`,
		),
	);

	assert.ok(
		rows.every((row) => row.tenant_id === b.id),
		`tenant-b sees only its own ${table}`,
	);
}

console.log('agents and workflows are scoped to their tenant');

await assert.rejects(
	app.query('SELECT 1 FROM auth."user"'),
	/permission denied/,
	'the app role cannot read Better Auth tables',
);

console.log(
	'werker_app cannot read Better Auth tables (users, sessions)',
);

await assert.rejects(
	app.with_tenant(a.id, (client) =>
		client.query(
			`INSERT INTO tenant_limits (tenant_id, max_running_runs)
			 VALUES ($1, 1000)`,
			[a.id],
		),
	),
	/permission denied/,
	'a tenant cannot set its own running-runs cap',
);

await assert.rejects(
	app.query('UPDATE instance_settings SET worker_concurrency = 1000'),
	/permission denied/,
	'the app role cannot change instance settings',
);

console.log(
	'the app role cannot change running-runs caps or instance settings',
);

// Exercise lifecycle writes as the restricted role. All fixture rows
// and notifications roll back, so a running worker never sees them.
const rollback = new Error('rollback lifecycle fixtures');

await assert.rejects(
	app.with_tenant(a.id, async (client) => {
		const fixture: Db = {
			...app,
			async with_tenant(tenant_id, fn) {
				await client.query(
					"SELECT set_config('app.tenant_id', $1, true)",
					[tenant_id],
				);

				try {
					return await fn(client);
				} finally {
					await client.query(
						"SELECT set_config('app.tenant_id', $1, true)",
						[a.id],
					);
				}
			},
		};

		// Savepoints keep expected PostgreSQL errors from aborting the fixture transaction.
		async function refused(
			sql: string,
			params: unknown[],
			pattern: RegExp,
		) {
			await client.query('SAVEPOINT expected_failure');

			try {
				await assert.rejects(client.query(sql, params), pattern);
			} finally {
				await client.query('ROLLBACK TO SAVEPOINT expected_failure');
				await client.query('RELEASE SAVEPOINT expected_failure');
			}
		}

		const agent = await client.query<{ id: string }>(
			"INSERT INTO agents (tenant_id, name, instructions) VALUES ($1, 'Factory fixture', 'Test') RETURNING id",
			[a.id],
		);

		const agent_id = agent.rows[0]!.id;

		const factory = await client.query<{ id: string }>(
			"INSERT INTO factories (tenant_id, name) VALUES ($1, 'Factory fixture') RETURNING id",
			[a.id],
		);

		const factory_id = factory.rows[0]!.id;
		await client.query(
			"INSERT INTO factory_members (tenant_id, factory_id, agent_id, role, responsibilities, model_id) VALUES ($1, $2, $3, 'lead', 'Test', 'test')",
			[a.id, factory_id, agent_id],
		);

		const thread_id = await insert_factory_thread(
			fixture,
			a.id,
			factory_id,
			'Fixture',
		);

		assert.ok(thread_id);

		const input = {
			content: 'Hello',
			idempotency_key: 'retry',
			recipients: [
				{
					agent_id,
					connection_id: a_connection.id,
					model_id: 'test',
				},
			],
		};

		const first = await enqueue_factory_message(
			fixture,
			a.id,
			factory_id,
			thread_id,
			input,
		);

		assert.deepEqual(
			await enqueue_factory_message(
				fixture,
				a.id,
				factory_id,
				thread_id,
				input,
			),
			first,
			'retry returns the same message and turns',
		);
		await assert.rejects(
			enqueue_factory_message(fixture, a.id, factory_id, thread_id, {
				...input,
				content: 'Different',
			}),
			/Idempotency key/,
		);

		const turn_run_id = first.run_ids[0];

		assert.ok(turn_run_id);

		const ask = await client.query(
			"INSERT INTO factory_asks (run_id, tenant_id, attempt, content, targets) VALUES ($1, $2, 1, 'Test', '[]')",
			[turn_run_id, a.id],
		);

		assert.equal(ask.rowCount, 1);

		const preset = await client.query(
			"INSERT INTO factory_presets (tenant_id, role, name, instructions, responsibilities, model_id) VALUES ($1, 'lead', 'Lead', 'Test', 'Test', 'test')",
			[a.id],
		);

		assert.equal(preset.rowCount, 1);

		const override = await client.query(
			"INSERT INTO role_permission_overrides (tenant_id, role, permission, allowed) VALUES ($1, 'viewer', 'run:agent', true)",
			[a.id],
		);

		assert.equal(override.rowCount, 1);

		// The app role may read and add to these, never change them.
		const append_only = [
			'factory_thread_participants',
			'factory_messages',
			'factory_turns',
		];

		for (const table of [
			'factories',
			'factory_members',
			'factory_threads',
			...append_only,
			'factory_asks',
			'factory_presets',
			'role_permission_overrides',
		]) {
			assert.equal(
				(
					await client.query(
						`SELECT 1 FROM ${table} WHERE tenant_id = $1`,
						[a.id],
					)
				).rowCount! > 0,
				true,
				`owner sees ${table}`,
			);
			await client.query(
				"SELECT set_config('app.tenant_id', $1, true)",
				[b.id],
			);
			assert.equal(
				(
					await client.query(
						`SELECT 1 FROM ${table} WHERE tenant_id = $1`,
						[a.id],
					)
				).rowCount,
				0,
				`other tenant cannot see ${table}`,
			);

			if (!append_only.includes(table))
				assert.equal(
					(
						await client.query(
							`UPDATE ${table} SET tenant_id = tenant_id WHERE tenant_id = $1`,
							[a.id],
						)
					).rowCount,
					0,
				);
			await client.query(
				"SELECT set_config('app.tenant_id', $1, true)",
				[a.id],
			);
		}

		await refused(
			'UPDATE factory_messages SET content = $1 WHERE id = $2',
			['changed', first.message_id],
			/permission denied/,
		);
		await refused(
			'DELETE FROM factory_messages WHERE id = $1',
			[first.message_id],
			/permission denied/,
		);
		await refused(
			'DELETE FROM factory_asks WHERE run_id = $1',
			[turn_run_id],
			/permission denied/,
		);
		await client.query(
			"SELECT set_config('app.tenant_id', $1, true)",
			[b.id],
		);
		await refused(
			"INSERT INTO factories (tenant_id, name) VALUES ($1, 'Forbidden')",
			[a.id],
			/row-level security/,
		);
		await client.query(
			"SELECT set_config('app.tenant_id', $1, true)",
			[a.id],
		);
		assert.equal(
			await archive_factory_thread(
				fixture,
				b.id,
				factory_id,
				thread_id,
			),
			false,
		);
		assert.deepEqual(
			await list_factory_messages(
				fixture,
				b.id,
				factory_id,
				thread_id,
			),
			[],
		);
		assert.equal(
			await archive_factory_thread(
				fixture,
				a.id,
				factory_id,
				thread_id,
			),
			true,
		);
		assert.equal(
			await archive_factory_thread(
				fixture,
				a.id,
				factory_id,
				thread_id,
			),
			false,
		);
		await assert.rejects(
			enqueue_factory_message(
				fixture,
				a.id,
				factory_id,
				thread_id,
				input,
			),
			/No open thread/,
		);
		assert.equal(
			(
				await list_factory_messages(
					fixture,
					a.id,
					factory_id,
					thread_id,
				)
			).length,
			1,
		);

		for (const kind of ['agent', 'workflow'] as const) {
			const id = await insert_run(fixture, a.id, {
				connection_id: a_connection.id,
				model_id: 'test',
				instructions: 'Original request',
				workflow: null,
				generate: true,
			});

			await client.query(
				"UPDATE runs SET status = 'running', attempts = 1, lease_until = now() + interval '1 minute' WHERE id = $1",
				[id],
			);

			const plan = {
				kind,
				name: 'Lifecycle test',
				agents: [{ name: 'Analyst', instructions: 'Standing role' }],
				steps: [
					{
						name: 'Report',
						agent: 'Analyst',
						instructions: 'Saved task',
					},
				],
			};

			const snapshot = await save_generated_workflow(
				fixture,
				a.id,
				id,
				plan,
			);

			const run = await get_run(fixture, a.id, id);
			assert.ok(run);
			assert.equal(run.is_workflow, kind === 'workflow');
			assert.equal(Boolean(run.agent_id), kind === 'agent');
			assert.equal(Boolean(run.workflow_id), kind === 'workflow');

			if (run.agent_id) {
				const agent = await get_agent(fixture, a.id, run.agent_id);
				assert.equal(agent?.task, 'Saved task');
				assert.equal(agent?.runs[0]?.id, id);
			}

			assert.deepEqual(
				await save_generated_workflow(fixture, a.id, id, plan),
				snapshot,
				'generation replay keeps the same definition',
			);
			assert.equal(
				await cancel_run(fixture, b.id, id),
				false,
				'another tenant cannot stop it',
			);
			assert.equal(
				await renew_run_lease(fixture, a.id, id, '30 seconds', 2),
				false,
				'another claim cannot renew it',
			);
			assert.equal(
				await renew_run_lease(fixture, a.id, id, '30 seconds', 1),
				true,
			);
			await finish_run(
				fixture,
				a.id,
				id,
				{ status: 'failed', result: null, error: 'Stale claim' },
				2,
			);
			await pause_run(
				fixture,
				a.id,
				id,
				{ index: 0, needs: 'Stale claim', outputs: [] },
				2,
			);
			assert.equal(
				(await get_run(fixture, a.id, id))?.status,
				'running',
				'stale claims cannot finish or pause a run',
			);
			await pause_run(
				fixture,
				a.id,
				id,
				{ index: 0, needs: 'Which website?', outputs: [] },
				1,
			);
			assert.equal(
				(await get_run(fixture, a.id, id))?.status,
				'needs_input',
			);
			await client.query(
				`INSERT INTO runs (tenant_id, connection_id, model_id, instructions, queued_at)
				 SELECT $1, $2, 'test', 'Newer run', now() + interval '1 minute'
				 FROM generate_series(1, 51)`,
				[a.id, a_connection.id],
			);
			assert.ok(
				(await list_decisions(fixture, a.id)).some(
					(decision) => decision.id === id,
				),
				'waiting questions remain visible beyond the latest 50 runs',
			);
			assert.ok(
				!(await list_decisions(fixture, b.id)).some(
					(decision) => decision.id === id,
				),
				'another tenant cannot see the question',
			);
			assert.equal(
				await answer_run(fixture, b.id, id, 'Cross-tenant answer', 0),
				false,
				'another tenant cannot answer',
			);
			assert.equal(
				await answer_run(fixture, a.id, id, 'Stale answer', 1),
				false,
				'a different pause generation cannot be answered',
			);
			assert.equal(
				await answer_run(fixture, a.id, id, 'First', 0),
				true,
			);
			assert.equal(
				await answer_run(fixture, a.id, id, 'Competing', 0),
				false,
				'only one answer can claim the same pause',
			);
			await client.query(
				"UPDATE runs SET status = 'running', attempts = 2, lease_until = now() + interval '1 minute' WHERE id = $1",
				[id],
			);
			await pause_run(
				fixture,
				a.id,
				id,
				{ index: 0, needs: 'A later question', outputs: [] },
				2,
			);
			assert.equal(
				await answer_run(fixture, a.id, id, 'Stale first answer', 0),
				false,
				'an old tab cannot answer a later pause',
			);
			assert.equal(
				(await get_run(fixture, a.id, id))?.needs,
				'A later question',
			);
			assert.equal(
				await cancel_run(fixture, a.id, id),
				true,
				'waiting work can be stopped',
			);
			await finish_run(
				fixture,
				a.id,
				id,
				{ status: 'done', result: 'Late result', error: null },
				1,
			);
			await pause_run(
				fixture,
				a.id,
				id,
				{ index: 0, needs: 'Late question', outputs: [] },
				1,
			);
			assert.equal(
				(await get_run(fixture, a.id, id))?.status,
				'cancelled',
				'late worker writes cannot undo stop',
			);
			assert.equal(
				await answer_run(fixture, a.id, id, 'Late answer', 0),
				false,
			);
			assert.equal(
				await renew_run_lease(fixture, a.id, id, '30 seconds', 1),
				false,
			);
			assert.equal(
				await cancel_run(fixture, a.id, id),
				false,
				'stop is terminal',
			);
		}

		for (const status of ['queued', 'running', 'done', 'failed']) {
			const id = await insert_run(fixture, a.id, {
				connection_id: a_connection.id,
				model_id: 'test',
				instructions: 'Stop test',
				workflow: null,
			});

			await client.query(
				'UPDATE runs SET status = $2 WHERE id = $1',
				[id, status],
			);
			assert.equal(
				await cancel_run(fixture, a.id, id),
				status === 'queued' || status === 'running',
			);
		}

		throw rollback;
	}),
	(cause: unknown) => cause === rollback,
);

console.log(
	'agent/workflow generation, replay, tenant-scoped stop and late-write guards passed (fixtures rolled back)',
);

await app.close();

console.log('RLS check passed');
