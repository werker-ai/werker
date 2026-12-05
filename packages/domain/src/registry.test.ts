import {
	abilities,
	adapters,
	capabilities,
	service_adapters,
	things,
	tools,
	triggers,
} from '@werkerai/domain';
import { expect, test } from 'vitest';

const entries = [
	...Object.entries(things),
	...Object.entries(triggers),
	...Object.entries(abilities),
];

test('an entry that is not offered says why', () => {
	const silent = entries.flatMap(([id, entry]) =>
		entry.status === 'offered' || ('reason' in entry && entry.reason)
			? []
			: [id],
	);

	expect(silent).toEqual([]);
});

test('a built ability has a tool and a planned one has none', () => {
	const provided = new Set<string>(
		Object.values(tools).flatMap((tool) => [...tool.provides]),
	);

	const wrong = Object.entries(abilities)
		.filter(
			([id, ability]) =>
				(ability.status === 'planned') === provided.has(id),
		)
		.map(([id]) => id);

	expect(wrong).toEqual([]);
});

test('members can be granted capability and service tools, not workflow control tools', () => {
	const selectable = Object.entries(tools)
		.filter(
			([, tool]) =>
				'member_selectable' in tool && tool.member_selectable,
		)
		.map(([name]) => name);

	expect(selectable).toEqual([
		'classify',
		'shell',
		'connections_list',
		'connection_request',
		'mcp_list_tools',
		'mcp_call_tool',
		'github_git',
	]);
});

test('service adapters are the adapters of kind service', () => {
	const services = Object.entries(adapters)
		.filter(([, adapter]) => adapter.kind === 'service')
		.map(([name]) => name);

	expect([...service_adapters]).toEqual(services);
});

test('a capability names a tool of its own name', () => {
	const mismatched = Object.entries(capabilities)
		.filter(([name, capability]) => capability.tool !== name)
		.map(([name]) => name);

	expect(mismatched).toEqual([]);
});
