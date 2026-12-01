import assert from 'node:assert/strict';
import type { Checks } from './context.ts';

// Checks that need no fixtures: what each workspace sees of rows that
// already exist, and what the app role may not touch at all.

export async function check_runs(
	{ app, a, b }: Checks,
	counts: { workspace_id: string; count: string }[],
) {
	const total_for = (id: string) =>
		Number(counts.find((row) => row.workspace_id === id)?.count ?? 0);

	const unscoped = await app.query('SELECT id FROM runs');

	assert.equal(unscoped.rowCount, 0, 'no workspace set: no rows');

	for (const workspace of [a, b]) {
		await app.with_workspace(workspace.id, async (client) => {
			const { rows } = await client.query<{ workspace_id: string }>(
				'SELECT workspace_id FROM runs',
			);

			assert.equal(rows.length, total_for(workspace.id));
			assert.ok(
				rows.every((row) => row.workspace_id === workspace.id),
			);
			console.log(
				`${workspace.name} sees ${rows.length} of its own runs`,
			);
		});
	}
}

async function check_secrets({ app, a, b, a_connection }: Checks) {
	if (!a_connection.secret_id) return;

	const secret_id = a_connection.secret_id;

	const b_sees_a_secret = await app.with_workspace(b.id, (client) =>
		client.query('SELECT id FROM secrets WHERE id = $1', [secret_id]),
	);

	assert.equal(
		b_sees_a_secret.rowCount,
		0,
		"b cannot read a's secret",
	);
	console.log("workspace-b cannot read workspace-a's secret");

	const a_sees_own_secret = await app.with_workspace(a.id, (client) =>
		client.query<{ sealed: string }>(
			'SELECT sealed FROM secrets WHERE id = $1',
			[secret_id],
		),
	);

	assert.ok(
		a_sees_own_secret.rows[0]?.sealed.startsWith('v1:'),
		'a reads its own secret, stored sealed',
	);
	console.log('workspace-a reads its own secret, stored sealed');
}

export async function check_connections(checks: Checks) {
	const { app, a, b, a_connection } = checks;

	const b_sees_a_connection = await app.with_workspace(
		b.id,
		(client) =>
			client.query('SELECT id FROM connections WHERE id = $1', [
				a_connection.id,
			]),
	);

	assert.equal(
		b_sees_a_connection.rowCount,
		0,
		"b cannot read a's connection",
	);

	console.log("workspace-b cannot read workspace-a's connection");

	await check_secrets(checks);

	await assert.rejects(
		app.with_workspace(b.id, (client) =>
			client.query(
				`INSERT INTO runs (workspace_id, connection_id, model_id, instructions)
				 VALUES ($1, $2, 'x', 'x')`,
				[a.id, a_connection.id],
			),
		),
		// The run trigger cannot see the other workspace's connection.
		/row-level security|Connection is unavailable/,
		'inserting a row for another workspace is refused',
	);

	console.log('cross-workspace insert refused');
}

export async function check_definitions({ app, a, b }: Checks) {
	await assert.rejects(
		app.with_workspace(b.id, (client) =>
			client.query(
				`INSERT INTO agents (workspace_id, name, instructions)
				 VALUES ($1, 'x', 'x')`,
				[a.id],
			),
		),
		/row-level security/,
		'inserting an agent for another workspace is refused',
	);

	for (const table of ['agents', 'workflows', 'workflow_steps']) {
		const { rows } = await app.with_workspace(b.id, (client) =>
			client.query<{ workspace_id: string }>(
				`SELECT workspace_id FROM ${table}`,
			),
		);

		assert.ok(
			rows.every((row) => row.workspace_id === b.id),
			`workspace-b sees only its own ${table}`,
		);
	}

	console.log('agents and workflows are scoped to their workspace');
}

export async function check_app_role_limits({ app, a }: Checks) {
	await assert.rejects(
		app.query('SELECT 1 FROM auth."user"'),
		/permission denied/,
		'the app role cannot read Better Auth tables',
	);

	console.log(
		'werker_app cannot read Better Auth tables (users, sessions)',
	);

	await assert.rejects(
		app.with_workspace(a.id, (client) =>
			client.query(
				`INSERT INTO workspace_limits (workspace_id, max_running_runs)
				 VALUES ($1, 1000)`,
				[a.id],
			),
		),
		/permission denied/,
		'a workspace cannot set its own running-runs cap',
	);

	await assert.rejects(
		app.query(
			'UPDATE instance_settings SET worker_concurrency = 1000',
		),
		/permission denied/,
		'the app role cannot change instance settings',
	);

	console.log(
		'the app role cannot change running-runs caps or instance settings',
	);
}
