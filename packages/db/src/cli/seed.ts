import pg from 'pg';
import { local_owner_url } from '../client.ts';

// Operator action: create two development tenants. Add each one's
// connection (with an encrypted key) with `pnpm connect`.
const tenants = ['tenant-a', 'tenant-b'];

const pool = new pg.Pool({
	connectionString:
		process.env.WERKER_OWNER_DATABASE_URL ??
		local_owner_url(process.env.POSTGRES_PORT),
});
for (const name of tenants) {
	const existing = await pool.query<{ id: string }>(
		'SELECT id FROM tenants WHERE name = $1',
		[name],
	);
	if (existing.rows[0]) {
		console.log(`${name} exists: ${existing.rows[0].id}`);
		continue;
	}
	const { rows } = await pool.query<{ id: string }>(
		'INSERT INTO tenants (name) VALUES ($1) RETURNING id',
		[name],
	);
	console.log(`${name} created: ${rows[0]!.id}`);
}
await pool.end();
