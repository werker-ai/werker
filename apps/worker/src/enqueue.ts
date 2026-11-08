import { parseArgs } from 'node:util';
import {
	APP_URL,
	create_pool,
	OWNER_URL,
	with_tenant,
} from './db.ts';

const { values, positionals } = parseArgs({
	allowPositionals: true,
	options: {
		tenant: { type: 'string', default: 'tenant-a' },
		model: { type: 'string', default: 'gpt-5.6-luna' },
		// Repeatable "name: instructions"; any step makes this a workflow.
		step: { type: 'string', multiple: true, default: [] },
	},
});
const steps = values.step.map((raw) => {
	const at = raw.indexOf(':');
	if (at < 1)
		throw new Error(`Step needs "name: instructions": ${raw}`);
	return {
		name: raw.slice(0, at).trim(),
		instructions: raw.slice(at + 1).trim(),
	};
});
const workflow = steps.length ? { steps } : null;
const instructions =
	positionals.join(' ').trim() ||
	(workflow
		? `Workflow: ${steps.map((s) => s.name).join(' -> ')}`
		: '');
if (!instructions) {
	console.error(
		'Usage: enqueue [--tenant name] [--model id] <instructions>',
	);
	process.exit(1);
}

// Resolving a tenant by name is an operator lookup; the run itself is
// inserted as the app, under row-level security.
const owner = create_pool(OWNER_URL);
const tenant = await owner.query<{ id: string }>(
	'SELECT id FROM tenants WHERE name = $1',
	[values.tenant],
);
await owner.end();
const tenant_id = tenant.rows[0]?.id;
if (!tenant_id) throw new Error(`Unknown tenant ${values.tenant}`);

const app = create_pool(APP_URL);
const run_id = await with_tenant(app, tenant_id, async (client) => {
	const connection = await client.query<{ id: string }>(
		'SELECT id FROM connections ORDER BY created_at LIMIT 1',
	);
	const connection_id = connection.rows[0]?.id;
	if (!connection_id) throw new Error('Tenant has no connection');
	const { rows } = await client.query<{ id: string }>(
		`INSERT INTO runs
		   (tenant_id, connection_id, model_id, instructions, workflow)
		 VALUES ($1, $2, $3, $4, $5) RETURNING id`,
		[tenant_id, connection_id, values.model, instructions, workflow],
	);
	return rows[0]!.id;
});
await app.end();
console.log(`queued run ${run_id}`);
