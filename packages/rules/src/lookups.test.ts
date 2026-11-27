import {
	lookup_request_problem,
	lookup_sources,
} from '@werkerai/rules';
import { expect, test } from 'vitest';

const tavily = {
	id: 'c-tavily',
	adapter: 'http',
	name: 'Tavily',
	service: 'tavily',
};

const slack = { id: 'c-slack', adapter: 'http', name: 'Slack' };
const svelte = { id: 'c-svelte', adapter: 'mcp', name: 'Svelte' };

test('search and page services and MCP connections are where creation can look', () => {
	const sources = lookup_sources([tavily, slack, svelte]);

	expect(sources.map((source) => source.name)).toEqual([
		'Tavily',
		'Svelte',
	]);
	expect(sources[0]?.how).toBe(
		'web_search: POST /search with {"query": "..."}; web: POST /extract with {"urls": ["https://..."]}',
	);
});

test('only a service\u2019s search and page requests are lookups', () => {
	expect(
		lookup_request_problem(tavily, 'post', '/search'),
	).toBeNull();
	expect(
		lookup_request_problem(tavily, 'POST', '/extract'),
	).toBeNull();
	expect(lookup_request_problem(tavily, 'GET', '/search')).toContain(
		'Only these requests are lookups',
	);
	expect(lookup_request_problem(tavily, 'POST', '/usage')).toContain(
		'Only these requests are lookups',
	);
	expect(
		lookup_request_problem(slack, 'POST', '/chat.postMessage'),
	).toBe(
		'This connection is not a web search or page-reading service.',
	);
});

test('a query string is not part of the path that is matched', () => {
	const brave = {
		id: 'c-brave',
		adapter: 'http',
		name: 'Brave',
		service: 'brave',
	};

	expect(
		lookup_request_problem(brave, 'GET', '/web/search?q=sveltekit'),
	).toBeNull();
});
