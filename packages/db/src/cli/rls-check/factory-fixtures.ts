import assert from 'node:assert/strict';
import {
	archive_factory_thread,
	insert_factory_thread,
	list_factory_messages,
} from '../../factories.ts';
import { enqueue_factory_message } from '../../factory-rooms.ts';
import { refused, use_tenant, type Fixture } from './context.ts';

/** The rows the factory checks create, for the checks after them. */
export type FactoryFixture = {
	agent_id: string;
	factory_id: string;
	thread_id: string;
	turn_run_id: string;
	message_id: string;
};

async function insert_id(
	{ client }: Fixture,
	sql: string,
	params: unknown[],
) {
	const { rows } = await client.query<{ id: string }>(sql, params);

	return rows[0]!.id;
}

// The app role may read and add to these, never change them.
const append_only = [
	'factory_thread_participants',
	'factory_messages',
	'factory_turns',
];

async function enqueue_with_retry(
	fx: Fixture,
	ids: { agent_id: string; factory_id: string; thread_id: string },
) {
	const { a, db, a_connection } = fx;
	const { agent_id, factory_id, thread_id } = ids;

	const input = {
		content: 'Hello',
		idempotency_key: 'retry',
		recipients: [
			{ agent_id, connection_id: a_connection.id, model_id: 'test' },
		],
	};

	const first = await enqueue_factory_message(
		db,
		a.id,
		factory_id,
		thread_id,
		input,
	);

	assert.deepEqual(
		await enqueue_factory_message(
			db,
			a.id,
			factory_id,
			thread_id,
			input,
		),
		first,
		'retry returns the same message and turns',
	);
	await assert.rejects(
		enqueue_factory_message(db, a.id, factory_id, thread_id, {
			...input,
			content: 'Different',
		}),
		/Idempotency key/,
	);

	return { first, input };
}

async function insert_factory_rows(fx: Fixture) {
	const { a } = fx;

	const agent_id = await insert_id(
		fx,
		"INSERT INTO agents (tenant_id, name, instructions) VALUES ($1, 'Factory fixture', 'Test') RETURNING id",
		[a.id],
	);

	const factory_id = await insert_id(
		fx,
		"INSERT INTO factories (tenant_id, name) VALUES ($1, 'Factory fixture') RETURNING id",
		[a.id],
	);

	await fx.client.query(
		"INSERT INTO factory_members (tenant_id, factory_id, agent_id, role, responsibilities, model_id) VALUES ($1, $2, $3, 'lead', 'Test', 'test')",
		[a.id, factory_id, agent_id],
	);

	const thread_id = await insert_factory_thread(
		fx.db,
		a.id,
		factory_id,
		'Fixture',
	);

	assert.ok(thread_id);

	return { agent_id, factory_id, thread_id };
}

async function insert_room_rows(fx: Fixture, turn_run_id: string) {
	const { client, a } = fx;

	const ask = await client.query(
		"INSERT INTO factory_asks (run_id, tenant_id, attempt, content, targets) VALUES ($1, $2, 1, 'Test', '[]')",
		[turn_run_id, a.id],
	);

	assert.equal(ask.rowCount, 1);

	const preset = await client.query(
		"INSERT INTO factory_presets (tenant_id, role, name, instructions, responsibilities, model_id) VALUES ($1, 'lead', 'Lead', 'Test', 'Test', 'test')",
		[a.id],
	);

	assert.equal(preset.rowCount, 1);

	const override = await client.query(
		"INSERT INTO role_permission_overrides (tenant_id, role, permission, allowed) VALUES ($1, 'viewer', 'run:agent', true)",
		[a.id],
	);

	assert.equal(override.rowCount, 1);
}

async function check_table_hidden(
	{ client, a, b }: Fixture,
	table: string,
) {
	assert.equal(
		(
			await client.query(
				`SELECT 1 FROM ${table} WHERE tenant_id = $1`,
				[a.id],
			)
		).rowCount! > 0,
		true,
		`owner sees ${table}`,
	);
	await use_tenant(client, b.id);
	assert.equal(
		(
			await client.query(
				`SELECT 1 FROM ${table} WHERE tenant_id = $1`,
				[a.id],
			)
		).rowCount,
		0,
		`other tenant cannot see ${table}`,
	);

	if (!append_only.includes(table))
		assert.equal(
			(
				await client.query(
					`UPDATE ${table} SET tenant_id = tenant_id WHERE tenant_id = $1`,
					[a.id],
				)
			).rowCount,
			0,
		);
	await use_tenant(client, a.id);
}

async function check_writes_refused(
	fx: Fixture,
	ids: { turn_run_id: string; message_id: string },
) {
	const { client, a, b } = fx;

	await refused(
		client,
		'UPDATE factory_messages SET content = $1 WHERE id = $2',
		['changed', ids.message_id],
		/permission denied/,
	);
	await refused(
		client,
		'DELETE FROM factory_messages WHERE id = $1',
		[ids.message_id],
		/permission denied/,
	);
	await refused(
		client,
		'DELETE FROM factory_asks WHERE run_id = $1',
		[ids.turn_run_id],
		/permission denied/,
	);
	await use_tenant(client, b.id);
	await refused(
		client,
		"INSERT INTO factories (tenant_id, name) VALUES ($1, 'Forbidden')",
		[a.id],
		/row-level security/,
	);
	await use_tenant(client, a.id);
}

async function check_thread_archive(
	fx: Fixture,
	f: FactoryFixture,
	input: Parameters<typeof enqueue_factory_message>[4],
) {
	const { a, b, db } = fx;
	const { factory_id, thread_id } = f;

	assert.equal(
		await archive_factory_thread(db, b.id, factory_id, thread_id),
		false,
	);
	assert.deepEqual(
		await list_factory_messages(db, b.id, factory_id, thread_id),
		[],
	);
	assert.equal(
		await archive_factory_thread(db, a.id, factory_id, thread_id),
		true,
	);
	assert.equal(
		await archive_factory_thread(db, a.id, factory_id, thread_id),
		false,
	);
	await assert.rejects(
		enqueue_factory_message(db, a.id, factory_id, thread_id, input),
		/No open thread/,
	);
	assert.equal(
		(await list_factory_messages(db, a.id, factory_id, thread_id))
			.length,
		1,
	);
}

/** Factory rooms: tenant isolation, append-only tables, archiving. */
export async function check_factory_rows(
	fx: Fixture,
): Promise<FactoryFixture> {
	const ids = await insert_factory_rows(fx);
	const { first, input } = await enqueue_with_retry(fx, ids);
	const turn_run_id = first.run_ids[0];

	assert.ok(turn_run_id);
	await insert_room_rows(fx, turn_run_id);

	for (const table of [
		'factories',
		'factory_members',
		'factory_threads',
		...append_only,
		'factory_asks',
		'factory_presets',
		'role_permission_overrides',
	])
		await check_table_hidden(fx, table);

	await check_writes_refused(fx, {
		turn_run_id,
		message_id: first.message_id,
	});

	const found = { ...ids, turn_run_id, message_id: first.message_id };
	await check_thread_archive(fx, found, input);

	return found;
}
