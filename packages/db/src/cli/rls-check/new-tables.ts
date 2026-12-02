import assert from 'node:assert/strict';
import { refused, use_workspace, type Fixture } from './context.ts';
import type { FactoryFixture } from './factory-fixtures.ts';

// Factory starters, changes by asking (to a starter or a factory), definition
// versions, score definitions, run scores and run totals: each is one
// workspace's, and the app role may change only what the schema's grants
// allow.

type Table = {
	name: string;
	/** Inserts one row for the workspace in `$1`. */
	insert: string;
	params: unknown[];
	/** What the app role is granted besides SELECT and INSERT. */
	can_update: boolean;
	can_delete: boolean;
};

async function check_isolated(fx: Fixture, table: Table) {
	const { client, a, b } = fx;

	const inserted = await client.query(table.insert, [
		a.id,
		...table.params,
	]);

	assert.equal(inserted.rowCount, 1, `${table.name}: a adds a row`);
	assert.ok(
		(
			await client.query(
				`SELECT 1 FROM ${table.name} WHERE workspace_id = $1`,
				[a.id],
			)
		).rowCount! > 0,
		`${table.name}: a sees its own row`,
	);

	await use_workspace(client, b.id);
	assert.equal(
		(
			await client.query(
				`SELECT 1 FROM ${table.name} WHERE workspace_id = $1`,
				[a.id],
			)
		).rowCount,
		0,
		`${table.name}: b cannot see a's rows`,
	);
	await refused(
		client,
		table.insert,
		[a.id, ...table.params],
		/row-level security/,
	);
	console.log(`${table.name} is scoped to its workspace`);
}

async function check_grants(fx: Fixture, table: Table) {
	const { client, a } = fx;

	const change = `UPDATE ${table.name} SET workspace_id = workspace_id WHERE workspace_id = $1`;
	const remove = `DELETE FROM ${table.name} WHERE workspace_id = $1`;

	// Still workspace b: a row that is not b's is not there to change.
	if (table.can_update)
		assert.equal(
			(await client.query(change, [a.id])).rowCount,
			0,
			`${table.name}: b cannot change a's rows`,
		);

	if (table.can_delete)
		assert.equal(
			(await client.query(remove, [a.id])).rowCount,
			0,
			`${table.name}: b cannot delete a's rows`,
		);

	await use_workspace(client, a.id);

	if (!table.can_update)
		await refused(client, change, [a.id], /permission denied/);

	if (!table.can_delete)
		await refused(client, remove, [a.id], /permission denied/);
}

async function insert_definition(fx: Fixture) {
	const { rows } = await fx.client.query<{ id: string }>(
		"INSERT INTO observability.score_definitions (workspace_id, name, question) VALUES ($1, 'Fixture', 'Is it right?') RETURNING id",
		[fx.a.id],
	);

	return rows[0]!.id;
}

/** The project tables checked, which point at no fixture. */
const project_tables = (): Table[] => [
	{
		name: 'projects',
		insert:
			"INSERT INTO projects (workspace_id, name) VALUES ($1, 'Fixture')",
		params: [],
		can_update: true,
		can_delete: true,
	},
	{
		name: 'project_saves',
		insert:
			"WITH made AS (INSERT INTO projects (workspace_id, name) VALUES ($1, 'Fixture saves') RETURNING id) INSERT INTO project_saves (workspace_id, project_id, commit_id) SELECT $1, id, 'fixture' FROM made",
		params: [],
		can_update: false,
		can_delete: false,
	},
	{
		name: 'project_previews',
		insert:
			"WITH made AS (INSERT INTO projects (workspace_id, name) VALUES ($1, 'Fixture previews') RETURNING id) INSERT INTO project_previews (workspace_id, project_id, commit_id, expires_at) SELECT $1, id, 'fixture', now() + interval '1 hour' FROM made",
		params: [],
		can_update: true,
		can_delete: false,
	},
	{
		name: 'project_removals',
		insert:
			'INSERT INTO project_removals (workspace_id, project_id) VALUES ($1, gen_random_uuid())',
		params: [],
		can_update: false,
		can_delete: true,
	},
];

/** API keys, which belong to a member of the workspace. */
const key_table = (member_id: string): Table => ({
	name: 'api_keys',
	insert:
		"INSERT INTO api_keys (workspace_id, member_id, name, key_hash, key_start, expires_at) VALUES ($1, $2, 'Fixture', 'fixture', 'fix', now())",
	params: [member_id],
	can_update: false,
	can_delete: true,
});

/** A run's durable state, and one of its records. */
const durable_tables = (factory: FactoryFixture): Table[] => [
	{
		name: 'durable.runs',
		insert:
			'INSERT INTO durable.runs (workspace_id, run_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
		params: [factory.turn_run_id],
		can_update: true,
		can_delete: true,
	},
	{
		name: 'durable.conversations',
		insert:
			'INSERT INTO durable.conversations (workspace_id, run_id, id, record) VALUES ($1, $2, 2, \'{"id":2}\')',
		params: [factory.turn_run_id],
		can_update: true,
		can_delete: true,
	},
];

/** Each table checked, inserting rows that point at the fixtures. */
function new_tables(
	factory: FactoryFixture,
	definition_id: string,
): Table[] {
	return [
		...project_tables(),
		{
			name: 'factory_starters',
			insert:
				"INSERT INTO factory_starters (workspace_id, name, members) VALUES ($1, 'Fixture', '[]')",
			params: [],
			can_update: true,
			can_delete: true,
		},
		{
			name: 'factory_teams',
			insert:
				"INSERT INTO factory_teams (workspace_id, factory_id, name, position) VALUES ($1, $2, 'Fixture team', 9)",
			params: [factory.factory_id],
			can_update: true,
			can_delete: true,
		},
		{
			// A change to a factory's team by asking.
			name: 'starter_changes',
			insert:
				"INSERT INTO starter_changes (workspace_id, target, factory_id, request, base_updated_at, error) VALUES ($1, 'factory', $2, 'Fixture', now(), 'Fixture')",
			params: [factory.factory_id],
			can_update: true,
			can_delete: false,
		},
		{
			name: 'starter_changes',
			insert:
				"WITH made AS (INSERT INTO factory_starters (workspace_id, name, members) VALUES ($1, 'Fixture changes', '[]') RETURNING id) INSERT INTO starter_changes (workspace_id, starter_id, request, base_updated_at, error) SELECT $1, id, 'Fixture', now(), 'Fixture' FROM made",
			params: [],
			can_update: true,
			can_delete: false,
		},
		{
			name: 'definition_versions',
			insert:
				"INSERT INTO definition_versions (workspace_id, entity_type, entity_id, version, snapshot, source) VALUES ($1, 'agent', $2, 1, '{}', 'system')",
			params: [factory.agent_id],
			can_update: false,
			can_delete: false,
		},
		{
			name: 'observability.score_definitions',
			insert:
				"INSERT INTO observability.score_definitions (workspace_id, name, question) VALUES ($1, 'Second', 'Is it done?')",
			params: [],
			can_update: true,
			can_delete: false,
		},
		{
			name: 'observability.run_scores',
			insert:
				"INSERT INTO observability.run_scores (workspace_id, run_id, definition_id, source) VALUES ($1, $2, $3, 'run_end')",
			params: [factory.turn_run_id, definition_id],
			can_update: true,
			can_delete: false,
		},
		{
			name: 'observability.run_totals',
			insert:
				"INSERT INTO observability.run_totals (workspace_id, run_id, work_id, work_started_at, status) VALUES ($1, $2, $2, now(), 'done')",
			params: [factory.turn_run_id],
			can_update: true,
			can_delete: false,
		},
		{
			name: 'run_batches',
			insert:
				'INSERT INTO run_batches (workspace_id, parent_run_id, position, concurrency) VALUES ($1, $2, 7, 1)',
			params: [factory.turn_run_id],
			can_update: false,
			can_delete: false,
		},
		{
			// A job: the turn's run, in a batch of its own of a new workflow.
			name: 'item_runs',
			insert:
				"WITH w AS (INSERT INTO workflows (workspace_id, name, description) VALUES ($1, 'Fixture', '') RETURNING id), b AS (INSERT INTO run_batches (workspace_id, parent_run_id, position, concurrency) VALUES ($1, $2, 8, 1) RETURNING id) INSERT INTO item_runs (run_id, workspace_id, batch_id, workflow_id, item_key, label) SELECT $2, $1, b.id, w.id, 'fixture', 'Fixture' FROM w, b",
			params: [factory.turn_run_id],
			can_update: false,
			can_delete: false,
		},
		// After run_totals: its rows belong to a run's totals.
		{
			name: 'observability.run_agent_totals',
			insert:
				'INSERT INTO observability.run_agent_totals (workspace_id, run_id, agent_id) VALUES ($1, $2, $3)',
			params: [factory.turn_run_id, factory.agent_id],
			can_update: false,
			can_delete: true,
		},
		...durable_tables(factory),
	];
}

export async function check_new_tables(
	fx: Fixture,
	factory: FactoryFixture,
) {
	const definition_id = await insert_definition(fx);

	for (const table of [
		key_table(fx.a.member_id),
		...new_tables(factory, definition_id),
	]) {
		await check_isolated(fx, table);
		await check_grants(fx, table);
	}

	console.log(
		'API keys, starters, changes by asking, versions, scores, run totals and batches are scoped to their workspace, and the app role cannot change what its grants withhold',
	);
}
