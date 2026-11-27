import * as db_api from '@werkerai/db';
import type {
	AgentSnapshot,
	DefinitionSnapshot,
	DefinitionVersion,
	VersionedType,
} from '@werkerai/domain';
import { beforeEach, expect, test, vi } from 'vitest';
import { run_model_connection } from './connections.ts';
import type { Database } from './database.ts';
import { list_history, restore_version } from './versions.ts';

vi.mock('@werkerai/db', async (original) => ({
	...(await original<typeof import('@werkerai/db')>()),
	delete_factory_preset: vi.fn(),
	get_definition_version: vi.fn(),
	list_definition_versions: vi.fn(),
	list_members_to_restore: vi.fn(),
	replace_workflow: vi.fn(),
	restore_agent: vi.fn(),
	restore_factory: vi.fn(),
	upsert_factory_preset: vi.fn(),
}));

vi.mock('./connections.ts', () => ({
	run_model_connection: vi.fn(async () => 'connection'),
}));

// SAFETY: @werkerai/db is mocked, so db is only handed on, never used.
const db = {} as Database;
const tenant_id = '00000000-0000-4000-8000-00000000000a';
const id = '00000000-0000-4000-8000-000000000001';

const ada = {
	source: 'user',
	actor_label: 'ada@example.com',
} as const;

const agent: AgentSnapshot = {
	name: 'Researcher',
	instructions: 'Find sources.',
	task: 'Research.',
	member: null,
};

const version = (
	entity_type: VersionedType,
	number: number,
	snapshot: DefinitionSnapshot,
): DefinitionVersion => ({
	id: `v${number}`,
	entity_type,
	entity_id: id,
	version: number,
	snapshot,
	source: 'user',
	actor_user_id: null,
	actor_label: 'ada@example.com',
	reason: null,
	run_id: null,
	created_at: '2026-11-24 10:00:00+00',
});

const stored = (found: DefinitionVersion) =>
	vi.mocked(db_api.get_definition_version).mockResolvedValue(found);

beforeEach(() => {
	vi.clearAllMocks();
});

test('a history compares each version with the one before it', async () => {
	vi.mocked(db_api.list_definition_versions).mockResolvedValue({
		versions: [
			version('agent', 2, { ...agent, name: 'Analyst' }),
			version('agent', 1, agent),
		],
		agent_names: {},
	});

	const history = await list_history(db, tenant_id, {
		type: 'agent',
		id,
	});

	expect(history).toMatchObject([
		{
			version: 2,
			current: true,
			changes: [
				{ field: 'name', before: 'Researcher', after: 'Analyst' },
			],
		},
		{ version: 1, current: false, changes: [] },
	]);
	// A history carries what changed, not the whole definition.
	expect(history[0]).not.toHaveProperty('snapshot');
});

test('an unknown kind or a malformed ID has no history and restores nothing', async () => {
	expect(
		await list_history(db, tenant_id, { type: 'run', id }),
	).toEqual([]);
	expect(
		await list_history(db, tenant_id, { type: 'agent', id: 'x' }),
	).toEqual([]);
	expect(
		await restore_version(
			db,
			tenant_id,
			{ type: 'factory_preset', id: 'owner', version: 1 },
			ada,
		),
	).toBeUndefined();
	expect(db_api.list_definition_versions).not.toHaveBeenCalled();
	expect(db_api.get_definition_version).not.toHaveBeenCalled();
});

test('restoring an agent checks its model and gives the reason', async () => {
	const member = {
		factory_id: id,
		role: 'member' as const,
		responsibilities: 'Write.',
		model_id: 'a/one',
		allowed_tools: [],
	};

	stored(version('agent', 3, { ...agent, member }));
	vi.mocked(db_api.restore_agent).mockResolvedValue({
		version: 5,
		name: 'Researcher',
	});

	expect(
		await restore_version(
			db,
			tenant_id,
			{ type: 'agent', id, version: 3 },
			ada,
		),
	).toEqual({ version: 5, name: 'Researcher' });
	expect(run_model_connection).toHaveBeenCalledWith(
		db,
		tenant_id,
		'a/one',
	);
	expect(db_api.restore_agent).toHaveBeenCalledWith(
		db,
		tenant_id,
		id,
		{ ...agent, member },
		{ ...ada, reason: 'Restored version 3' },
		'Member Researcher restored to its version 3',
	);
});

test('a model no longer offered stops a restore before anything is written', async () => {
	stored(
		version('factory', 1, {
			name: 'Team',
			description: '',
			conversation_prompt: null,
			turn_limit: null,
			listen: true,
			members: [
				{
					agent_id: id,
					name: 'Lead',
					instructions: 'Lead.',
					role: 'lead',
					responsibilities: 'Lead.',
					model_id: 'gone',
					allowed_tools: [],
				},
			],
		}),
	);
	// SAFETY: restore_version reads only model_id from these members.
	vi.mocked(db_api.list_members_to_restore).mockResolvedValue([
		{ model_id: 'gone' },
	] as Awaited<ReturnType<typeof db_api.list_members_to_restore>>);
	vi.mocked(run_model_connection).mockRejectedValueOnce(
		new TypeError('No connection offers model gone.'),
	);

	await expect(
		restore_version(
			db,
			tenant_id,
			{ type: 'factory', id, version: 1 },
			ada,
		),
	).rejects.toThrow('No connection offers model gone.');
	expect(db_api.restore_factory).not.toHaveBeenCalled();
});

test('a workflow whose step lost its agent is not restored', async () => {
	stored(
		version('workflow', 1, {
			name: 'Report',
			description: '',
			steps: [
				{ name: 'Write', agent_id: id, instructions: 'Write.' },
			],
		}),
	);
	vi.mocked(db_api.replace_workflow).mockResolvedValue({
		status: 'unknown_agents',
		steps: [0],
	});

	await expect(
		restore_version(
			db,
			tenant_id,
			{ type: 'workflow', id, version: 1 },
			ada,
		),
	).rejects.toThrow('Step 1 uses an agent that no longer exists.');
});

test('a preset goes back to the built-in by removing the tenant’s version', async () => {
	stored(
		version('factory_preset', 1, {
			customised: false,
			name: 'Factory lead',
			instructions: 'Lead.',
			responsibilities: 'Lead.',
			model_id: null,
			allowed_tools: null,
		}),
	);

	expect(
		await restore_version(
			db,
			tenant_id,
			{ type: 'factory_preset', id: 'lead', version: 1 },
			ada,
		),
	).toEqual({ name: 'Factory lead' });
	expect(db_api.delete_factory_preset).toHaveBeenCalledWith(
		db,
		tenant_id,
		'lead',
		{ ...ada, reason: 'Restored version 1' },
	);
	expect(db_api.upsert_factory_preset).not.toHaveBeenCalled();
});
