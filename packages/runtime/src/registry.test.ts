import { obj } from '@earendil-works/pi-schema';
import { adapters, service_adapters, tools } from '@werkerai/domain';
import { configured_tools } from '@werkerai/rules';
import { expect, test } from 'vitest';
import { capability_extension } from './tools/capabilities.ts';
import {
	service_tools,
	type RuntimeConnection,
} from './tools/service-tools.ts';
import { define_tool } from './tools/define.ts';

const connection = (adapter: string): RuntimeConnection => ({
	id: adapter,
	adapter,
	name: adapter,
	base_url: 'https://service.example',
	key: 'private-fixture',
	config: {},
});

test('a connection gives a run the tools the registry lists for its adapter', () => {
	for (const adapter of service_adapters) {
		const names = service_tools(
			[connection(adapter)],
			() => true,
			'gateway',
		).map((tool) => tool.name);

		expect(names, adapter).toEqual([...adapters[adapter].tools]);
	}
});

test('a bound capability becomes the tool the registry names', () => {
	const extension = capability_extension(
		[
			{
				name: 'classify',
				version: '1',
				description: 'fixture',
				run: async () => ({}),
				metered: async () => ({ value: {}, usage: null }),
				model: null,
			},
		],
		null,
	);

	// classify@1 also gives classify_rows, from the same binding.
	expect(extension.tools?.map((tool) => tool.name)).toEqual([
		'classify',
		'classify_rows',
	]);
	expect(Object.keys(tools)).toContain('classify');
});

test('a tool the registry does not list is a type error', () => {
	const unlisted = () =>
		define_tool({
			// @ts-expect-error the registry has no tool of this name
			name: 'not_in_the_registry',
			description: 'fixture',
			parameters: obj({}),
			execute: async () => ({ output: [] }),
		});

	expect(unlisted).toBeTypeOf('function');
});

test('a run gets the service tools the shared rule says it should', () => {
	const routes = [
		{ git: null, sandbox: null },
		{ git: 'gateway', sandbox: { network: 'gateway' } },
		{
			git: 'provider',
			sandbox: {
				network: 'open',
				key_references: false,
				provider_git: true,
			},
		},
	] as const;

	for (const { git, sandbox } of routes) {
		for (const present of [
			[],
			['http'],
			['mcp'],
			['github'],
			['github', 'http', 'mcp'],
		]) {
			const names = service_tools(
				present.map(connection),
				() => true,
				git,
			).map((tool) => tool.name);

			const expected = configured_tools({
				bound: [],
				adapters: present,
				sandbox,
			}).filter((name) => name !== 'shell');

			expect(names, `${present.join()} ${git}`).toEqual(expected);
		}
	}
});
