import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { JsonValue } from '@werkerai/domain';
import { expect, test, vi } from 'vitest';
import { look_up_tool, most_lookups } from './look-up.ts';
import type { Lookups } from '../types.ts';

type Execute = ReturnType<typeof look_up_tool>['execute'];

// SAFETY: look_up does not read the harness API.
const api = {} as Parameters<Execute>[1];

const listed: JsonValue = {
	tools: [
		{ name: 'get-docs', annotations: { readOnlyHint: true } },
		{ name: 'write-file', annotations: { readOnlyHint: false } },
		{ name: 'unmarked' },
	],
};

/** Fake lookups, with each call's mock beside them. */
const lookups = () => {
	const request = vi.fn<Lookups['request']>(async () => ({
		status: 200,
		body: { results: ['SvelteKit 3'] },
	}));

	const mcp_call = vi.fn<Lookups['mcp_call']>(async () => ({
		content: [{ type: 'text', text: 'routing docs' }],
	}));

	const fake: Lookups = {
		sources: [
			{ id: 'search', name: 'Tavily', adapter: 'http', how: '' },
			{ id: 'docs', name: 'Svelte', adapter: 'mcp', how: '' },
		],
		request_problem: (_id, _method, path) =>
			path === '/search' ? null : 'Only /search is a lookup.',
		request,
		mcp_tools: async () => listed,
		mcp_call,
	};

	return { fake, request, mcp_call };
};

const look = (
	fake: Lookups | undefined,
	args: Parameters<Execute>[0],
) => look_up_tool(fake).execute(args, api, BACKGROUND_CONTEXT);

const search = {
	about: 'the current SvelteKit version',
	connection_id: 'search',
	method: 'POST',
	path: '/search',
	body: { query: 'SvelteKit latest version' },
};

test('a search goes to the service and its reply comes back as text', async () => {
	const { fake, request } = lookups();
	const result = await look(fake, search);

	expect(request).toHaveBeenCalledExactlyOnceWith(
		'search',
		{ method: 'POST', path: '/search', body: search.body },
		undefined,
	);
	expect(result.output).toEqual([
		{
			type: 'text',
			text: '{"status":200,"body":{"results":["SvelteKit 3"]}}',
		},
	]);
});

test('a request that is not a lookup is refused before it is made', async () => {
	const { fake, request } = lookups();

	await expect(
		look(fake, { ...search, path: '/account' }),
	).rejects.toThrow('Only /search is a lookup.');
	expect(request).not.toHaveBeenCalled();
});

test('a connection that is not a source, or a run with none, is refused', async () => {
	await expect(
		look(lookups().fake, { ...search, connection_id: 'slack' }),
	).rejects.toThrow(
		'Nothing can be looked up through this connection.',
	);
	await expect(look(undefined, search)).rejects.toThrow(
		'Nothing can be looked up',
	);
});

test('an MCP source lists its tools, and calls only one marked read-only', async () => {
	const { fake, mcp_call } = lookups();
	const docs = { about: 'SvelteKit routing', connection_id: 'docs' };

	const listed = await look(fake, docs);

	expect(listed.output).toEqual([
		{ type: 'text', text: expect.stringContaining('get-docs') },
	]);
	expect(mcp_call).not.toHaveBeenCalled();

	await look(fake, {
		...docs,
		tool: 'get-docs',
		arguments: { section: 'routing' },
	});
	expect(mcp_call).toHaveBeenCalledExactlyOnceWith(
		'docs',
		'get-docs',
		{ section: 'routing' },
		undefined,
	);

	for (const tool of ['write-file', 'unmarked'])
		await expect(look(fake, { ...docs, tool })).rejects.toThrow(
			'not marked read-only',
		);
	await expect(
		look(fake, { ...docs, tool: 'absent' }),
	).rejects.toThrow('no tool absent');
	expect(mcp_call).toHaveBeenCalledOnce();
});

test('a long reply is cut', async () => {
	const { fake, request } = lookups();

	request.mockResolvedValue({
		body: 'x'.repeat(20_000),
	});

	const result = await look(fake, search);

	expect(result.output).toEqual([
		{
			type: 'text',
			text: expect.stringMatching(/… \(cut: ask for less\)$/),
		},
	]);
});

test('one conversation looks up only so many things', async () => {
	const tool = look_up_tool(lookups().fake);

	for (let made = 0; made < most_lookups; made++)
		await tool.execute(search, api, BACKGROUND_CONTEXT);

	await expect(
		tool.execute(search, api, BACKGROUND_CONTEXT),
	).rejects.toThrow(`At most ${most_lookups} lookups`);
});
