import { adapter_chat_models } from '@werkerai/connections';
import {
	archive_factory_thread,
	create_factory,
	create_factory_thread,
	get_factory,
	get_factory_thread,
	list_factory_threads,
	send_factory_message,
	set_factory_settings,
	update_factory_member,
} from '@werkerai/core';
import {
	insert_factory,
	list_allowed_models,
	list_connection_models,
	type Db,
} from '@werkerai/db';
import { expect, test, vi } from 'vitest';

vi.mock('@werkerai/db', async (original) => ({
	...(await original<typeof import('@werkerai/db')>()),
	list_connection_models: vi.fn(),
	list_allowed_models: vi.fn(),
	insert_factory: vi.fn(),
}));

// SAFETY: validation paths don't access the DB; the creation test mocks its reads and insert.
const db = {} as Db;
const agent_id = '00000000-0000-4000-8000-000000000001';

const member = {
	agent_id,
	role: 'lead' as const,
	responsibilities: 'Lead',
	model_id: 'test',
};

test('resolves the whole team with one read of connections and allowed models', async () => {
	const model_id = adapter_chat_models('openai')[0]!.id;
	vi.mocked(list_connection_models).mockResolvedValue([
		{
			id: 'connection',
			adapter: 'openai',
			created_at: '',
			models_checked_at: null,
			models_check_error: null,
			model_ids: [model_id],
		},
	]);
	vi.mocked(list_allowed_models).mockResolvedValue([model_id]);
	vi.mocked(insert_factory).mockResolvedValue('factory');

	await expect(
		create_factory(db, 'workspace', {
			name: 'Team',
			description: '',
			members: [
				{ ...member, model_id },
				{
					...member,
					role: 'member',
					model_id,
					allowed_tools: ['mcp_call_tool'],
				},
			],
		}),
	).resolves.toBe('factory');
	expect(list_connection_models).toHaveBeenCalledOnce();
	expect(list_allowed_models).toHaveBeenCalledOnce();
});

test('requires one lead and a specialist before touching the database', async () => {
	await expect(
		create_factory(db, 'workspace', {
			name: 'Team',
			description: '',
			members: [member],
		}),
	).rejects.toThrow('one lead');
	await expect(
		create_factory(db, 'workspace', {
			name: 'Team',
			description: '',
			members: [member, member],
		}),
	).rejects.toThrow('one lead');
});

test('rejects malformed tool names before accessing the database', async () => {
	await expect(
		create_factory(db, 'workspace', {
			name: 'Team',
			description: '',
			members: [
				{ ...member, allowed_tools: ['shell@1'] },
				{ ...member, role: 'member' },
			],
		}),
	).rejects.toThrow('Allowed tools must be tool names');
});

test('rejects a preset used for the wrong role before database access', async () => {
	await expect(
		create_factory(db, 'workspace', {
			name: 'Team',
			description: '',
			members: [
				{ ...member, agent_id: 'preset:member' },
				{ ...member, agent_id: 'preset:member', role: 'member' },
			],
		}),
	).rejects.toThrow('Each member needs');
});

test('member configuration rejects invalid identifiers and unsupported tools before database access', async () => {
	const input = {
		model_id: 'test',
		responsibilities: 'Lead',
		allowed_tools: ['shell'],
	};

	await expect(
		update_factory_member(db, 'workspace', 'bad', agent_id, input),
	).rejects.toThrow('Invalid');

	await expect(
		update_factory_member(db, 'workspace', agent_id, agent_id, {
			...input,
			allowed_tools: ['unknown'],
		}),
	).rejects.toThrow('supported tool names');
});

test('rejects malformed identifiers and empty messages', async () => {
	await expect(
		get_factory(db, 'workspace', 'not-an-id'),
	).resolves.toBeUndefined();
	await expect(
		create_factory_thread(db, 'workspace', 'bad', {
			subject: 'Task',
		}),
	).resolves.toBeUndefined();
	await expect(
		send_factory_message(db, 'workspace', 'bad', 'bad', {
			recipient_agent_ids: [agent_id],
			content: '',
			idempotency_key: 'key',
		}),
	).rejects.toThrow('message needs');
});

test('thread reads and changes with malformed identifiers return nothing before database access', async () => {
	await expect(
		list_factory_threads(db, 'workspace', 'bad'),
	).resolves.toEqual([]);
	await expect(
		get_factory_thread(db, 'workspace', agent_id, 'bad'),
	).resolves.toBeUndefined();
	await expect(
		archive_factory_thread(db, 'workspace', 'bad', agent_id),
	).resolves.toBe(false);
	expect(() =>
		create_factory_thread(db, 'workspace', agent_id, {
			subject: '  ',
		}),
	).toThrow('A thread needs a subject.');
});

test('a message needs valid recipients and a short idempotency key', async () => {
	const input = {
		recipient_agent_ids: [agent_id],
		content: 'Hello',
		idempotency_key: 'key',
	};

	for (const change of [
		{ recipient_agent_ids: [] },
		{ recipient_agent_ids: [agent_id, 'bad'] },
		{ content: '  ' },
		{ idempotency_key: ' ' },
		{ idempotency_key: 'k'.repeat(201) },
	]) {
		await expect(
			send_factory_message(db, 'workspace', agent_id, agent_id, {
				...input,
				...change,
			}),
		).rejects.toThrow(
			'A message needs a thread, at least one recipient, content and an idempotency key.',
		);
	}
});

test('factory settings are checked before database access', async () => {
	const settings = {
		conversation_prompt: '',
		turn_limit: null,
		listen: false,
	};

	expect(() =>
		set_factory_settings(db, 'workspace', agent_id, {
			...settings,
			turn_limit: 0,
		}),
	).toThrow('The turn limit must be a whole number above 0.');
	expect(() =>
		set_factory_settings(db, 'workspace', agent_id, {
			...settings,
			conversation_prompt: 'x'.repeat(20001),
		}),
	).toThrow('The conversation prompt is too long.');
	await expect(
		set_factory_settings(db, 'workspace', 'bad', settings),
	).resolves.toBe(false);
});
