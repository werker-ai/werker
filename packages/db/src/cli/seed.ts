import pg from 'pg';
import { local_owner_url } from '../client.ts';

// Operator action: create two tenants, each with one AI connection.
// secret_ref "env:NAME" is a spike shortcut for a stored secret.
const tenants = [
	{
		name: 'tenant-a',
		adapter: 'openai',
		secret_ref: 'env:OPENAI_API_KEY',
	},
	{
		name: 'tenant-b',
		adapter: 'fireworks',
		secret_ref: 'env:FIREWORKS_API_KEY',
	},
];

const pool = new pg.Pool({
	connectionString:
		process.env.WERKER_OWNER_DATABASE_URL ??
		local_owner_url(process.env.POSTGRES_PORT),
});
for (const tenant of tenants) {
	const existing = await pool.query<{ id: string }>(
		'SELECT id FROM tenants WHERE name = $1',
		[tenant.name],
	);
	if (existing.rows[0]) {
		console.log(`${tenant.name} exists: ${existing.rows[0].id}`);
		continue;
	}
	const { rows } = await pool.query<{ id: string }>(
		'INSERT INTO tenants (name) VALUES ($1) RETURNING id',
		[tenant.name],
	);
	const id = rows[0]!.id;
	await pool.query(
		`INSERT INTO connections (tenant_id, adapter, secret_ref)
		 VALUES ($1, $2, $3)`,
		[id, tenant.adapter, tenant.secret_ref],
	);
	console.log(`${tenant.name} created: ${id}`);
}
await pool.end();
