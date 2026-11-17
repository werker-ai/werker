import {
	create_factory,
	create_factory_thread,
	get_factory,
	send_factory_message,
	update_factory_member,
} from '@werkerai/core';
import type { Db } from '@werkerai/db';
import { expect, test } from 'vitest';

// SAFETY: these validation paths return before accessing the database.
const db = {} as Db;
const agent_id = '00000000-0000-4000-8000-000000000001';

const member = {
	agent_id,
	role: 'lead' as const,
	responsibilities: 'Lead',
	model_id: 'test',
};

test('requires one lead and a specialist before touching the database', async () => {
	await expect(
		create_factory(db, 'tenant', {
			name: 'Team',
			description: '',
			members: [member],
		}),
	).rejects.toThrow('one lead');
	await expect(
		create_factory(db, 'tenant', {
			name: 'Team',
			description: '',
			members: [member, member],
		}),
	).rejects.toThrow('one lead');
});

test('rejects malformed tool names before accessing the database', async () => {
	await expect(
		create_factory(db, 'tenant', {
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
		create_factory(db, 'tenant', {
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
		update_factory_member(db, 'tenant', 'bad', agent_id, input),
	).rejects.toThrow('Invalid');

	await expect(
		update_factory_member(db, 'tenant', agent_id, agent_id, {
			...input,
			allowed_tools: ['unknown'],
		}),
	).rejects.toThrow('supported tool names');
});

test('rejects malformed identifiers and empty messages', async () => {
	await expect(
		get_factory(db, 'tenant', 'not-an-id'),
	).resolves.toBeUndefined();
	await expect(
		create_factory_thread(db, 'tenant', 'bad', { subject: 'Task' }),
	).resolves.toBeUndefined();
	await expect(
		send_factory_message(db, 'tenant', 'bad', 'bad', {
			recipient_agent_ids: [agent_id],
			content: '',
			idempotency_key: 'key',
		}),
	).rejects.toThrow('message needs');
});
