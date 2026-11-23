import { obj } from '@earendil-works/pi-schema';
import { adapters, service_adapters, tools } from '@werkerai/domain';
import { expect, test } from 'vitest';
import { capability_extension } from './capabilities.ts';
import {
	service_tools,
	type RuntimeConnection,
} from './service-tools.ts';
import { define_tool } from './tool.ts';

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
			true,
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
			},
		],
		null,
	);

	expect(extension.tools?.map((tool) => tool.name)).toEqual([
		'classify',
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
