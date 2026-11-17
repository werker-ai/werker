import {
	cancel_run,
	finish_run,
	request_factory_delegation,
	type Db,
	type Queryable,
} from '@werkerai/db';
import { expect, test, vi } from 'vitest';
import { advance_factory_delegation } from './factory-delegations.ts';

const input = {
	agent_id: 'specialist',
	task: 'Research',
	model_id: 'model',
	connection_id: 'connection',
};

function fixture(responses: unknown[]) {
	const query = vi.fn(async (_sql: string, _values?: unknown[]) =>
		responses.shift(),
	);

	// The fake implements the string query overload used by these transactions.
	// @ts-expect-error The pg stream and callback overloads are not used.
	const client_query: Queryable['query'] = query;

	const unused = (): never => {
		throw new Error('Unexpected call');
	};

	const db: Db = {
		query: unused,
		with_tenant: async (_tenant, fn) =>
			fn({
				// SAFETY: the fixture implements the string query overload used here.
				query: ((sql: string, values?: unknown[]) =>
					sql.startsWith(
						'SELECT id FROM runs WHERE id = $1 FOR UPDATE',
					)
						? Promise.resolve({ rows: [] })
						: query(sql, values)) as Queryable['query'],
			}),
		with_user: unused,
		listen: unused,
		close: unused,
	};

	return { db, query, client: { query: client_query } };
}

test('replaying the same delegation does not create a second request', async () => {
	const { db, query } = fixture([
		{ rows: [{ factory_id: 'factory', thread_id: 'thread' }] },
		{
			rows: [
				{
					target_agent_id: 'specialist',
					task: 'Research',
					lead_attempt: 1,
				},
			],
		},
	]);

	await request_factory_delegation(
		db,
		'tenant',
		'lead-run',
		1,
		input,
	);
	expect(query).toHaveBeenCalledTimes(2);
});

test('rejects a second, different delegation', async () => {
	const { db } = fixture([
		{ rows: [{ factory_id: 'factory', thread_id: 'thread' }] },
		{
			rows: [
				{
					target_agent_id: 'specialist',
					task: 'Other',
					lead_attempt: 1,
				},
			],
		},
	]);

	await expect(
		request_factory_delegation(db, 'tenant', 'lead-run', 1, input),
	).rejects.toThrow('already delegated');
});

test('a recovered attempt replaces a stale reservation', async () => {
	const { db, query } = fixture([
		{ rows: [{ factory_id: 'factory', thread_id: 'thread' }] },
		{
			rows: [
				{
					target_agent_id: 'specialist',
					task: 'Old',
					lead_attempt: 1,
				},
			],
		},
		{ rowCount: 1 },
		{ rowCount: 1 },
		{ rowCount: 0 },
		{ rowCount: 1 },
		{ rowCount: 1 },
	]);

	await request_factory_delegation(
		db,
		'tenant',
		'lead-run',
		2,
		input,
	);
	expect(query.mock.calls[4]?.[0]).toContain(
		'd.lead_attempt = r.attempts',
	);
	expect(query.mock.calls[5]?.[0]).toContain(
		'lease_until > clock_timestamp()',
	);
	expect(query.mock.calls[6]?.[0]).toContain(
		'ON CONFLICT (lead_run_id) DO UPDATE',
	);
	expect(query.mock.calls[6]?.[1]?.[8]).toBe(2);
});

test('rejects a lease that expires while waiting for the specialist', async () => {
	const { db, query } = fixture([
		{ rows: [{ factory_id: 'factory', thread_id: 'thread' }] },
		{ rows: [] },
		{ rowCount: 1 },
		{ rowCount: 1 },
		{ rowCount: 0 },
		{ rowCount: 0 },
	]);

	await expect(
		request_factory_delegation(db, 'tenant', 'lead-run', 1, input),
	).rejects.toThrow('no longer active');
	expect(query).toHaveBeenCalledTimes(6);
	expect(query.mock.calls[0]?.[0]).toContain(
		'lease_until > clock_timestamp()',
	);
});

test.each([
	[
		'failed',
		'failed',
		null,
		'The specialist run failed without a report.',
		true,
	],
	[
		'empty',
		'done',
		'  ',
		'The specialist completed without a report.',
		false,
	],
] as const)(
	'%s specialist advances with a safe summary',
	async (_label, status, result, summary, specialist_only) => {
		const { db, query } = fixture([
			{ rowCount: 1 },
			{ rows: [] },
			{
				rows: [
					{
						lead_run_id: 'lead',
						agent_id: 'agent',
						original_request: 'request',
						task: 'task',
					},
				],
			},
			{ rows: [] },
			{ rows: [{ id: 'followup' }] },
			{ rows: [] },
			{ rows: [] },
			{ rows: [] },
		]);

		await finish_run(
			db,
			'tenant',
			'run',
			{ status, result, error: 'private error' },
			1,
		);
		expect(query.mock.calls[1]?.[1]).toEqual([
			'run',
			specialist_only,
		]);
		expect(query.mock.calls[5]?.[1]?.[5]).toBe(summary);
		expect(query.mock.calls[7]?.[0]).toContain(
			'factory_messages_changed',
		);
	},
);

test('a lead that delegates and reports nothing still queues the specialist', async () => {
	const { db, query } = fixture([
		{ rowCount: 1 },
		{
			rows: [
				{
					factory_id: 'factory',
					thread_id: 'thread',
					target_agent_id: 'specialist',
					task: 'Research',
					lead_agent_id: 'lead',
				},
			],
		},
		{ rows: [] },
		{ rows: [{ id: 'specialist-run' }] },
		{ rows: [] },
		{ rows: [] },
		{ rows: [] },
	]);

	await finish_run(
		db,
		'tenant',
		'lead-run',
		{ status: 'done', result: '', error: null },
		1,
	);
	expect(query.mock.calls[1]?.[1]).toEqual(['lead-run', false]);
	// No empty reply is published; the next write is the specialist run.
	expect(query.mock.calls[3]?.[0]).toContain('INSERT INTO runs');
	expect(query.mock.calls[4]?.[1]?.[5]).toBe('Research');
	expect(query.mock.calls[5]?.[1]).toEqual([
		'lead-run',
		'specialist-run',
	]);
	expect(query).toHaveBeenCalledTimes(7);
});

test('cancelled specialist advances with a safe summary', async () => {
	const { db, query } = fixture([
		{ rowCount: 1 },
		{ rows: [] },
		{
			rows: [
				{
					lead_run_id: 'lead',
					agent_id: 'agent',
					original_request: 'request',
					task: 'task',
				},
			],
		},
		{ rows: [] },
		{ rows: [{ id: 'followup' }] },
		{ rows: [] },
		{ rows: [] },
		{ rows: [] },
	]);

	await cancel_run(db, 'tenant', 'run');
	expect(query.mock.calls[5]?.[1]?.[5]).toBe(
		'The specialist run was cancelled without a report.',
	);
	expect(query.mock.calls[7]?.[0]).toContain(
		'factory_messages_changed',
	);
});

test('lead completion queues the specialist and records the addressed task', async () => {
	const delegation = {
		factory_id: 'factory',
		thread_id: 'thread',
		target_agent_id: 'specialist',
		task: 'Research',
		target_model_id: 'model',
		target_connection_id: 'connection',
		name: 'Researcher',
		instructions: 'Research',
		responsibilities: 'Investigate',
		lead_agent_id: 'lead',
	};

	const { client, query } = fixture([
		{ rows: [delegation] },
		{ rows: [] },
		{ rows: [{ author: 'user', content: 'Earlier context' }] },
		{ rows: [{ id: 'specialist-run' }] },
		{ rows: [] },
		{ rows: [] },
	]);

	await expect(
		advance_factory_delegation(
			client,
			'tenant',
			'lead-run',
			'I will delegate.',
		),
	).resolves.toBe(true);
	expect(query.mock.calls[0]?.[0]).toContain(
		'd.lead_attempt = r.attempts',
	);
	expect(query.mock.calls[2]?.[0]).toContain('LIMIT 100');
	expect(query.mock.calls[3]?.[1]?.[3]).toContain('Earlier context');
	expect(query.mock.calls[4]?.[0]).toContain(
		'INSERT INTO factory_messages',
	);
	expect(query.mock.calls[5]?.[1]).toEqual([
		'lead-run',
		'specialist-run',
	]);
});

test('specialist completion queues one lead follow-up with original request', async () => {
	const delegation = {
		lead_run_id: 'lead-run',
		factory_id: 'factory',
		thread_id: 'thread',
		target_agent_id: 'specialist',
		agent_id: 'lead',
		connection_id: 'connection',
		model_id: 'model',
		name: 'Lead',
		instructions: 'Lead',
		responsibilities: 'Coordinate',
		task: 'Research',
		original_request: 'Help me',
	};

	const { client, query } = fixture([
		{ rows: [] },
		{ rows: [delegation] },
		{ rows: [{ author: 'user', content: 'Earlier context' }] },
		{ rows: [{ id: 'followup-run' }] },
		{ rows: [] },
		{ rows: [] },
	]);

	await expect(
		advance_factory_delegation(
			client,
			'tenant',
			'specialist-run',
			'Found it',
		),
	).resolves.toBe(true);
	expect(query.mock.calls[2]?.[0]).toContain('LIMIT 100');
	expect(query.mock.calls[3]?.[1]?.[3]).toContain('Earlier context');
	expect(query.mock.calls[3]?.[1]?.[3]).toContain('Help me');
	expect(query.mock.calls[5]?.[1]).toEqual([
		'lead-run',
		'followup-run',
	]);
});
