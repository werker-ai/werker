import type { Db, Queryable } from '@werkerai/db';
import {
	archive_factory_thread,
	discard_agent_equipment,
	enqueue_factory_message,
	factory_run_allowed_tools,
	insert_factory,
	insert_run,
	list_factory_messages,
	list_factory_presets,
	save_agent_equipment,
	update_agent,
	update_factory_member,
} from '@werkerai/db';
import { expect, test, vi } from 'vitest';

const input = {
	content: 'Hello',
	idempotency_key: 'key',
	recipients: [
		{
			agent_id: 'agent',
			connection_id: 'connection',
			model_id: 'model',
		},
	],
};

function fake_db(responses: unknown[]) {
	const query = vi.fn(async (_sql: string, _values?: unknown[]) =>
		responses.shift(),
	);

	// The fake implements the string-query overload exercised by this test.
	// @ts-expect-error The unused pg stream and callback overloads are not faked.
	const client_query: Queryable['query'] = query;

	const unused = () => {
		throw new Error('Unexpected database operation');
	};

	const db: Db = {
		query: unused,
		with_tenant: async (_tenant, fn) => fn({ query: client_query }),
		with_user: unused,
		listen: unused,
		close: unused,
	};

	return { db, query };
}

test('presets create independent agents for each factory member', async () => {
	const { db, query } = fake_db([
		{ rows: [{ id: 'factory' }] },
		// Its one team.
		{ rows: [{ id: 'team' }] },
		{ rows: [{ id: 'lead' }] },
		{ rows: [] },
		{ rows: [{ id: 'member' }] },
		{ rows: [] },
		// Recording version 1: the members to snapshot, then the factory.
		{ rows: [] },
		{ rows: [] },
	]);

	await expect(
		insert_factory(db, 'tenant', {
			name: 'Team',
			description: '',
			members: [
				{
					agent_id: 'preset:lead',
					role: 'lead',
					model_id: 'model',
					responsibilities: 'Lead',
				},
				{
					agent_id: 'preset:member',
					role: 'member',
					model_id: 'model',
					responsibilities: 'Help',
				},
			],
		}),
	).resolves.toBe('factory');
	expect(query.mock.calls[3]?.[1]?.[2]).toBe('lead');
	expect(query.mock.calls[5]?.[1]?.[2]).toBe('member');
	// The lead is in no team; the member in the one team.
	expect(query.mock.calls[3]?.[1]?.[7]).toBeNull();
	expect(query.mock.calls[5]?.[1]?.[7]).toBe('team');
});

test('member configuration is scoped by tenant and factory', async () => {
	const { db, query } = fake_db([{ rows: [] }]);
	await expect(
		update_factory_member(db, 'tenant', 'factory', 'member', {
			responsibilities: 'Help',
			model_id: 'model',
			allowed_tools: ['shell'],
		}),
	).resolves.toBe(false);
	expect(query.mock.calls[0]?.[0]).toContain(
		'm.tenant_id = $1 AND m.factory_id = $2 AND m.id = $3',
	);
});

test('thread messages include files from the producing run', async () => {
	const artifacts = [
		{ id: 'file', name: 'report.txt', run_id: 'source' },
	];

	const { db, query } = fake_db([{ rows: [{ artifacts }] }]);
	await expect(
		list_factory_messages(db, 'tenant', 'factory', 'thread'),
	).resolves.toEqual([{ artifacts }]);
	expect(query.mock.calls[0]?.[0]).toContain(
		'FROM step_files f WHERE f.run_id = m.run_id',
	);
});

test('standalone member runs are rejected even without active factory work', async () => {
	const { db, query } = fake_db([{ rowCount: 1 }]);
	await expect(
		insert_run(db, 'tenant', {
			connection_id: 'connection',
			model_id: 'model',
			instructions: 'Work',
			workflow: null,
			agent_id: 'agent',
		}),
	).rejects.toThrow(
		'Factory members must be launched from their factory',
	);
	expect(query.mock.calls[0]?.[0]).toContain('FOR UPDATE OF a');
	expect(query).toHaveBeenCalledTimes(1);
});

test('unrelated standalone agents still launch', async () => {
	const { db } = fake_db([
		{ rowCount: 0 },
		{ rows: [{ id: 'run' }] },
	]);

	await expect(
		insert_run(db, 'tenant', {
			connection_id: 'connection',
			model_id: 'model',
			instructions: 'Work',
			workflow: null,
			agent_id: 'agent',
		}),
	).resolves.toBe('run');
});

test('standalone workflows cannot launch factory members', async () => {
	const { db } = fake_db([{ rowCount: 1 }]);
	await expect(
		insert_run(db, 'tenant', {
			connection_id: 'connection',
			model_id: 'model',
			instructions: 'Work',
			workflow: {
				steps: [
					{
						name: 'Member',
						instructions: 'Work',
						agent: {
							id: 'agent',
							name: 'Member',
							instructions: 'Help',
						},
					},
				],
			},
		}),
	).rejects.toThrow(
		'Factory members must be launched from their factory',
	);
});

test('member configuration is refused while the team is working', async () => {
	const { db, query } = fake_db([
		{ rows: [{ agent_id: 'agent' }] },
		{ rows: [] },
		{ rowCount: 1 },
	]);

	await expect(
		update_factory_member(db, 'tenant', 'factory', 'member', {
			responsibilities: 'Help',
			model_id: 'model',
			allowed_tools: [],
		}),
	).rejects.toThrow('work in progress');
	// Dispatch takes the same factory lock before it queues turns.
	expect(query.mock.calls[1]?.[0]).toContain('FOR UPDATE OF f');
	expect(query.mock.calls[2]?.[0]).toContain('factory_turns');
});

test('ordinary agent edits and equipment discard are refused while the team is working', async () => {
	for (const operation of [
		(db: Db) =>
			update_agent(db, 'tenant', 'agent', {
				name: 'Name',
				instructions: 'Help',
			}),
		(db: Db) => discard_agent_equipment(db, 'tenant', 'agent'),
	]) {
		const { db, query } = fake_db([
			{ rows: [{ instructions: 'Help', task: 'Task' }], rowCount: 1 },
			{ rows: [] },
			{ rowCount: 1 },
		]);

		await expect(operation(db)).rejects.toThrow('work in progress');
		expect(query.mock.calls[0]?.[0]).toContain('FOR UPDATE');
		expect(query.mock.calls[2]?.[0]).toContain('factory_turns');
	}
});

test('runtime equipment save is not blocked by active work', async () => {
	const { db, query } = fake_db([
		{ rowCount: 1 },
		{ rowCount: 0 },
		{ rowCount: 1 },
	]);

	await save_agent_equipment(db, 'tenant', {
		agent_id: 'agent',
		procedure: 'Work',
		run_id: 'run',
	});
	expect(query).toHaveBeenCalledTimes(3);
});

test('factory run preferences distinguish standalone and missing members', async () => {
	for (const [rows, expected] of [
		[[], null],
		[[{ allowed_tools: null }], []],
		[[{ allowed_tools: ['shell'] }], ['shell']],
	] as const) {
		const { db, query } = fake_db([{ rows }]);
		await expect(
			factory_run_allowed_tools(db, 'tenant', 'run'),
		).resolves.toEqual(expected);
		expect(query.mock.calls[0]?.[0]).toContain('factory_turns');
	}
});

test('archive is tenant-scoped and notifies thread subscribers', async () => {
	const { db, query } = fake_db([{ rowCount: 1 }, { rows: [] }]);
	await expect(
		archive_factory_thread(db, 'tenant', 'factory', 'thread'),
	).resolves.toBe(true);
	expect(query.mock.calls[0]?.[0]).toContain('tenant_id = $1');
	expect(query.mock.calls[1]?.[0]).toContain(
		'factory_messages_changed',
	);
});

test('archive does not notify when absent', async () => {
	const { db, query } = fake_db([{ rowCount: 0 }]);
	await expect(
		archive_factory_thread(db, 'tenant', 'factory', 'thread'),
	).resolves.toBe(false);
	expect(query).toHaveBeenCalledTimes(1);
});

test('archived threads reject new messages', async () => {
	const { db } = fake_db([
		{ rows: [] },
		{ rows: [{ status: 'archived' }] },
	]);

	await expect(
		enqueue_factory_message(db, 'tenant', 'factory', 'thread', input),
	).rejects.toThrow('No open thread');
});

test('a retry returns the same turns without queueing more', async () => {
	const { db, query } = fake_db([
		{ rows: [] },
		{ rows: [{ status: 'open' }] },
		{
			rows: [
				{ id: 'message', content: 'Hello', recipients: ['agent'] },
			],
		},
		{ rows: [{ run_id: 'run' }] },
	]);

	await expect(
		enqueue_factory_message(db, 'tenant', 'factory', 'thread', input),
	).resolves.toEqual({ message_id: 'message', run_ids: ['run'] });
	expect(query).toHaveBeenCalledTimes(4);
});

test.each([
	[
		'different content',
		{ content: 'Different', recipients: ['agent'] },
	],
	['different members', { content: 'Hello', recipients: ['other'] }],
])('rejects reuse of a key with %s', async (_label, prior) => {
	const { db, query } = fake_db([
		{ rows: [] },
		{ rows: [{ status: 'open' }] },
		{ rows: [{ id: 'message', ...prior }] },
	]);

	await expect(
		enqueue_factory_message(db, 'tenant', 'factory', 'thread', input),
	).rejects.toThrow('different message');
	expect(query).toHaveBeenCalledTimes(3);
});

test('a message must address at least one member, each once', async () => {
	for (const recipients of [
		[],
		[input.recipients[0]!, input.recipients[0]!],
	]) {
		const { db } = fake_db([
			{ rows: [] },
			{ rows: [{ status: 'open' }] },
		]);

		await expect(
			enqueue_factory_message(db, 'tenant', 'factory', 'thread', {
				...input,
				recipients,
			}),
		).rejects.toThrow('at least one member');
	}
});

test('role presets fall back to the built-in until a tenant edits one', async () => {
	const { db } = fake_db([
		{
			rows: [
				{
					role: 'member',
					name: 'Researcher',
					instructions: 'Research',
					responsibilities: 'Find sources',
					model_id: 'model',
					allowed_tools: ['shell'],
				},
			],
		},
	]);

	const presets = await list_factory_presets(db, 'tenant');

	expect(presets.map((preset) => preset.role)).toEqual([
		'lead',
		'member',
	]);
	expect(presets[0]).toMatchObject({
		name: 'Factory lead',
		model_id: null,
		allowed_tools: null,
		customised: false,
	});
	expect(presets[1]).toMatchObject({
		name: 'Researcher',
		allowed_tools: ['shell'],
		customised: true,
	});
});
