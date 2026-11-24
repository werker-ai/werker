import assert from 'node:assert/strict';
import pg from 'pg';
import {
	create_db,
	local_app_url,
	local_owner_url,
} from '../client.ts';
import {
	fixture_db,
	rollback,
	type Checks,
	type Connection,
	type Fixture,
} from './rls-check/context.ts';
import { check_factory_rows } from './rls-check/factory-fixtures.ts';
import { check_new_tables } from './rls-check/new-tables.ts';
import {
	check_app_role_limits,
	check_connections,
	check_definitions,
	check_runs,
} from './rls-check/read-isolation.ts';
import { check_run_lifecycle } from './rls-check/run-lifecycle.ts';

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

const { rows: connections } = await owner.query<Connection>(
	'SELECT id, tenant_id, secret_id FROM connections',
);

await owner.end();

assert.equal(
	tenants.length,
	2,
	'add tenant-a and tenant-b with pnpm add-user',
);

const [a, b] = tenants;

const a_connection = connections.find(
	(row) => row.tenant_id === a.id,
);

assert.ok(a_connection, 'tenant-a has a connection');

const app = create_db(
	process.env.WERKER_DATABASE_URL ?? local_app_url(port),
);

const checks: Checks = { app, a, b, a_connection };

await check_runs(checks, counts);

await check_connections(checks);

await check_definitions(checks);

await check_app_role_limits(checks);

// Exercise lifecycle writes as the restricted role. All fixture rows
// and notifications roll back, so a running worker never sees them.
await assert.rejects(
	app.with_tenant(a.id, async (client) => {
		const fx: Fixture = {
			...checks,
			client,
			db: fixture_db(app, client, a.id),
		};

		const factory = await check_factory_rows(fx);
		await check_new_tables(fx, factory);
		await check_run_lifecycle(fx);

		throw rollback;
	}),
	(cause: unknown) => cause === rollback,
);

console.log(
	'agent/workflow generation, replay, tenant-scoped stop and late-write guards passed (fixtures rolled back)',
);

await app.close();

console.log('RLS check passed');
