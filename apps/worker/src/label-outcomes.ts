import {
	connect_database,
	read_master_key,
	resolve_workspace,
} from '@werkerai/core';
import { label_unlabelled_runs } from '@werkerai/runtime';
import { parseArgs } from 'node:util';

// Labels what a workspace's stopped runs came to, newest first: the
// backfill for runs that stopped before outcomes were labelled.
const { values } = parseArgs({
	options: {
		workspace: { type: 'string', default: 'workspace-a' },
		limit: { type: 'string', default: '500' },
	},
});

const db = connect_database(process.env.WERKER_DATABASE_URL);

try {
	const workspace_id = await resolve_workspace(db, values.workspace);

	if (!workspace_id)
		throw new Error(`Unknown workspace ${values.workspace}`);

	const counts = await label_unlabelled_runs(
		db,
		read_master_key(process.env.WERKER_SECRET_KEY),
		workspace_id,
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
