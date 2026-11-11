import assert from 'node:assert/strict';
import pg from 'pg';
import {
	create_db,
	local_app_url,
	local_owner_url,
	type Db,
} from '../client.ts';
import {
	answer_run,
	cancel_run,
	finish_run,
	get_run,
	insert_run,
	pause_run,
	renew_run_lease,
} from '../runs.ts';
import { get_agent, save_generated_workflow } from '../workflows.ts';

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

const [a, b] = tenants as [
	{ id: string; name: string },
	{ id: string; name: string },
];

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

		for (const kind of ['agent', 'workflow'] as const) {
			const id = await insert_run(fixture, a.id, {
				connection_id: a_connection.id,
				model_id: 'test',
				instructions: 'Original request',
				workflow: null,
				generate: true,
			});

			await client.query(
				"UPDATE runs SET status = 'running', attempts = 1 WHERE id = $1",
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
				await answer_run(fixture, a.id, id, 'Late answer'),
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
