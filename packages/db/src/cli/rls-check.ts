import assert from 'node:assert/strict';
import pg from 'pg';
import {
	create_db,
	local_app_url,
	local_owner_url,
} from '../client.ts';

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

await app.close();
console.log('RLS check passed');
