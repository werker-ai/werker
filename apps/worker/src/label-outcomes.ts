import {
	connect_database,
	read_master_key,
	resolve_tenant,
} from '@werkerai/core';
import { label_unlabelled_runs } from '@werkerai/runtime';
import { parseArgs } from 'node:util';

// Labels what a tenant's stopped runs came to, newest first: the
// backfill for runs that stopped before outcomes were labelled.
const { values } = parseArgs({
	options: {
		tenant: { type: 'string', default: 'tenant-a' },
		limit: { type: 'string', default: '500' },
	},
});

const db = connect_database(process.env.WERKER_DATABASE_URL);

try {
	const tenant_id = await resolve_tenant(db, values.tenant);

	if (!tenant_id) throw new Error(`Unknown tenant ${values.tenant}`);

	const counts = await label_unlabelled_runs(
		db,
		read_master_key(process.env.WERKER_SECRET_KEY),
		tenant_id,
		Number(values.limit),
	);

	console.log(
		[...counts]
			.map(([label, n]) => `${label ?? 'unlabelled'} ${n}`)
			.join(', ') || 'no unlabelled runs',
	);
} finally {
	await db.close();
}
