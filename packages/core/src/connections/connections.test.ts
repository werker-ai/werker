import { open_secret, secret_context } from '@werkerai/connections';
import {
	insert_connection,
	list_connection_summaries,
	read_instance_settings,
	type Db,
} from '@werkerai/db';
import type {
	ConnectionSummary,
	InstanceSettingsView,
} from '@werkerai/domain';
import { expect, test, vi } from 'vitest';
import {
	add_provider_connection,
	list_workspace_connections,
	list_workspace_tools,
} from './connections.ts';

vi.mock('@werkerai/db', async (original) => ({
	...(await original<typeof import('@werkerai/db')>()),
	insert_connection: vi.fn(async () => 'connection-id'),
	list_connection_summaries: vi.fn(),
	read_instance_settings: vi.fn(),
}));

const summary = (
	adapter: string,
	capabilities: readonly string[],
): ConnectionSummary => ({
	id: adapter,
	adapter,
	base_url: null,
	created_at: '2026-11-23T00:00:00Z',
	name: adapter,
	config: {},
	checked_at: null,
	check_error: null,
	capabilities,
});

const instance: InstanceSettingsView = {
	sandbox_adapter: 'docker-gvisor',
	sandbox_key_set: false,
	host_check: {
		host: null,
		cpus: null,
		memory_mb: null,
		checked_at: null,
		error: null,
	},
	worker_concurrency: 1,
	default_workspace_run_limit: null,
	sandbox_host: null,
	sandbox_image: 'node:22-alpine',
	sandbox_memory_mb: null,
	sandbox_cpus: null,
	sandbox_pids_limit: null,
	sandbox_max_running: null,
	sandbox_stop_waiting: true,
	sandbox_network: 'none',
	sandbox_allowed_hosts: [],
	attachment_count: 5,
	attachment_file_mb: 10,
};

// SAFETY: insert_connection is mocked and never accesses the placeholder.
const db = {} as Db;
const master_key = Buffer.alloc(32, 1);

test('provider connections reject unknown adapters and empty keys', () => {
	expect(() =>
		add_provider_connection(db, 'workspace', {
			adapter: 'unknown',
			key: 'test',
			master_key,
		}),
	).toThrow('Unknown model provider');
	expect(() =>
		add_provider_connection(db, 'workspace', {
			adapter: 'openai',
			key: ' ',
			master_key,
		}),
	).toThrow('empty');
});

test('provider credentials are encrypted before reaching the database', async () => {
	await add_provider_connection(db, 'workspace', {
		adapter: 'openai',
		key: 'test-provider-key',
		master_key,
	});
	const stored = vi.mocked(insert_connection).mock.calls.at(-1)?.[2];
	expect(stored?.adapter).toBe('openai');
	expect(stored?.secret?.sealed).not.toContain('test-provider-key');
	expect(
		open_secret(
			master_key,
			stored!.secret!.sealed,
			secret_context('workspace', stored!.secret!.id),
		),
	).toBe('test-provider-key');
});

test('a connection is listed with its bindings and the tools its adapter gives a run', async () => {
	vi.mocked(list_connection_summaries).mockResolvedValue([
		summary('openai', ['classify@1']),
		summary('github', []),
	]);

	const listed = await list_workspace_connections(db, 'workspace');

	expect(listed.map((connection) => connection.capabilities)).toEqual(
		[
			['classify@1'],
			['connections_list@1', 'connection_request@1', 'github_git@1'],
		],
	);
});

test('a workspace’s tools and abilities come from its bindings, connections and sandbox', async () => {
	vi.mocked(list_connection_summaries).mockResolvedValue([
		summary('openai', ['classify@1']),
		summary('github', []),
	]);
	vi.mocked(read_instance_settings).mockResolvedValue({
		...instance,
		sandbox_host: null,
	});

	// No sandbox host: no shell, and no Git even with GitHub connected.
	await expect(
		list_workspace_tools(db, 'workspace'),
	).resolves.toEqual({
		tools: [
			'classify',
			'classify_rows',
			'connections_list',
			'connection_request',
		],
		labels: [
			'classify@1',
			'classify_rows@1',
			'connections_list@1',
			'connection_request@1',
		],
		abilities: ['code', 'ask_user', 'classify', 'http_service'],
	});

	vi.mocked(read_instance_settings).mockResolvedValue({
		...instance,
		sandbox_host: 'ssh://sandbox.example',
		sandbox_network: 'gateway',
	});

	const online = await list_workspace_tools(db, 'workspace');

	expect(online.tools).toContain('shell');
	expect(online.tools).toContain('github_git');
	expect(online.abilities).toContain('web');
});
