import assert from 'node:assert/strict';
import {
	APP_URL,
	create_pool,
	OWNER_URL,
	with_tenant,
} from './db.ts';

// Checks that the app role only sees its tenant's rows.
const owner = create_pool(OWNER_URL);
const { rows: tenants } = await owner.query<{
	id: string;
	name: string;
}>(
	`SELECT id, name FROM tenants WHERE name IN ('tenant-a', 'tenant-b')
	 ORDER BY name`,
);
const { rows: counts } = await owner.query<{
	tenant_id: string;
	count: string;
}>('SELECT tenant_id, count(*) FROM runs GROUP BY tenant_id');
const { rows: connections } = await owner.query<{
	id: string;
	tenant_id: string;
}>('SELECT id, tenant_id FROM connections');
await owner.end();
assert.equal(tenants.length, 2, 'run db:seed first');
const [a, b] = tenants as [
	{ id: string; name: string },
	{ id: string; name: string },
];
const total_for = (id: string) =>
	Number(counts.find((row) => row.tenant_id === id)?.count ?? 0);

const app = create_pool(APP_URL);

const unscoped = await app.query('SELECT id FROM runs');
assert.equal(unscoped.rowCount, 0, 'no tenant set: no rows');

for (const tenant of [a, b]) {
	await with_tenant(app, tenant.id, async (client) => {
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

const b_sees_a_connection = await with_tenant(app, b.id, (client) =>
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

await assert.rejects(
	with_tenant(app, b.id, (client) =>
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
await app.end();
console.log('RLS check passed');
