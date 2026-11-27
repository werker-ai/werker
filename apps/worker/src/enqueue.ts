import {
	connect_database,
	queue_run,
	record_script_run,
	resolve_tenant,
} from '@werkerai/core';
import { parseArgs } from 'node:util';

const { values, positionals } = parseArgs({
	allowPositionals: true,
	options: {
		tenant: { type: 'string', default: 'tenant-a' },
		model: { type: 'string', default: 'gpt-5.6-luna' },
		// Repeatable "name: instructions"; any step makes this a workflow.
		step: { type: 'string', multiple: true, default: [] },
		// Generate the workflow's steps from this description.
		describe: { type: 'string' },
		// Shape the described work first, as /new does: it stops for
		// questions and a brief, answered on its page.
		shape: { type: 'boolean', default: false },
	},
});

const steps = values.step.map((raw) => {
	const at = raw.indexOf(':');

	if (at < 1)
		throw new Error(`Step needs "name: instructions": ${raw}`);

	return {
		name: raw.slice(0, at),
		instructions: raw.slice(at + 1),
	};
});

const db = connect_database(process.env.WERKER_DATABASE_URL);

try {
	const tenant_id = await resolve_tenant(db, values.tenant);

	if (!tenant_id) throw new Error(`Unknown tenant ${values.tenant}`);

	const run_id = await queue_run(db, tenant_id, {
		model_id: values.model,
		instructions: positionals.join(' '),
		steps,
		describe: values.describe,
		shape: values.shape,
	});

	await record_script_run(
		db,
		tenant_id,
		'enqueue',
		'run.queued',
		run_id,
		{
			model_id: values.model,
		},
	);
	console.log(`queued run ${run_id}`);
} finally {
	await db.close();
}
