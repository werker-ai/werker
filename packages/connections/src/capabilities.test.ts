import {
	bind_capabilities,
	create_tool_registry,
	type CapabilityImplementation,
} from '@werkerai/connections';
import { expect, test } from 'vitest';

const echo_classifier: CapabilityImplementation = {
	name: 'classify',
	version: '1',
	adapter: 'test-adapter',
	description: 'Test classifier',
	create:
		({ connection, secret }) =>
		async (args) => ({
			connection: connection.id,
			secret: secret ?? null,
			args,
		}),
};

test('binds a capability to the connection the operator chose', async () => {
	const tools = await bind_capabilities({
		bindings: [
			{ name: 'classify', version: '1', connection_id: 'local' },
		],
		connections: [
			{ id: 'local', adapter: 'test-adapter', secret_ref: 'key' },
		],
		implementations: [echo_classifier],
		resolve_secret: async (ref) => `secret-for-${ref}`,
	});

	const registry = create_tool_registry(tools);

	expect(registry.list()).toEqual([
		{
			name: 'classify',
			version: '1',
			description: 'Test classifier',
		},
	]);
	expect(await registry.call('classify', { state: 'x' })).toEqual({
		connection: 'local',
		secret: 'secret-for-key',
		args: { state: 'x' },
	});
});

test('rejects a binding with no implementation for the adapter', async () => {
	await expect(
		bind_capabilities({
			bindings: [
				{ name: 'classify', version: '1', connection_id: 'other' },
			],
			connections: [{ id: 'other', adapter: 'other-adapter' }],
			implementations: [echo_classifier],
			resolve_secret: async () => undefined,
		}),
	).rejects.toThrow('no implementation for adapter other-adapter');
});

test('reports capabilities a saved program needs but cannot get', () => {
	const registry = create_tool_registry([
		{
			name: 'classify',
			version: '2',
			description: 'Newer classifier',
			run: async () => null,
		},
	]);

	expect(
		registry.unmet([{ name: 'classify', version: '1' }]),
	).toEqual([{ name: 'classify', version: '1', available: '2' }]);
});

test('rejects duplicate tool names', () => {
	const tool = {
		name: 'reason',
		version: '1',
		description: 'Reasoning call',
		run: async () => null,
	};

	expect(() => create_tool_registry([tool, tool])).toThrow(
		'Duplicate tool: reason',
	);
});
