import { service_catalog } from '#lib/connections/catalog.js';
import type { ConnectionSummary } from '@werkerai/domain';
import { expect, test } from 'vitest';
import {
	category_options,
	connected_counts,
	connection_rows,
	connection_status,
	connection_summary,
	filter_rows,
	is_filtered,
	status_options,
	status_variant,
} from './connection-rows.ts';

const catalog = service_catalog(['openai']);

const github: ConnectionSummary = {
	id: 'github',
	adapter: 'github',
	name: 'Source repositories',
	base_url: null,
	config: { repositories: ['owner/repo'] },
	created_at: '2026-11-10T12:00:00Z',
	checked_at: '2026-11-10T12:00:00Z',
	check_error: null,
	capabilities: ['github@1'],
};

const slack: ConnectionSummary = {
	...github,
	id: 'slack',
	adapter: 'http',
	name: 'Team chat',
	base_url: 'https://slack.com/api',
	config: { auth: 'bearer', check_path: '/auth.test' },
	check_error: 'Credentials were rejected.',
	capabilities: [],
};

const own_api: ConnectionSummary = {
	...github,
	id: 'own',
	adapter: 'http',
	name: 'Orders',
	base_url: 'https://orders.example.test/v1',
	config: { auth: 'bearer' },
	checked_at: null,
	capabilities: [],
};

const rows = connection_rows([github, slack, own_api], catalog);
const none = { query: '', categories: [], statuses: [] };

const names = (list: typeof rows) =>
	list.map((row) => row.connection.name);

test('a failed check outranks a passed one, and a connection never checked is not tested', () => {
	expect(connection_status(slack)).toBe('Needs attention');
	expect(status_variant(slack)).toBe('destructive');
	expect(connection_status(github)).toBe('Connected');
	expect(status_variant(github)).toBe('secondary');
	expect(connection_status(own_api)).toBe('Not tested');
	expect(status_variant(own_api)).toBe('outline');
});

test('each row has its catalogue entry, category name and status', () => {
	expect(
		rows.map((row) => [row.entry.id, row.category, row.status]),
	).toEqual([
		['github', 'Code', 'Connected'],
		['slack', 'Messaging', 'Needs attention'],
		['http', 'Custom', 'Not tested'],
	]);
	expect(rows[0]?.connection).toBe(github);
});

test('no search and no filter shows every row', () => {
	expect(is_filtered(none)).toBe(false);
	expect(is_filtered({ ...none, query: '   ' })).toBe(false);
	expect(filter_rows(rows, none)).toEqual(rows);
});

test('a search matches every word against the name, address, service, category and status', () => {
	const search = (query: string) =>
		names(filter_rows(rows, { ...none, query }));

	expect(is_filtered({ ...none, query: 'slack' })).toBe(true);
	expect(search('slack')).toEqual(['Team chat']);
	expect(search('SOURCE code')).toEqual(['Source repositories']);
	expect(search('orders.example')).toEqual(['Orders']);
	expect(search('needs attention')).toEqual(['Team chat']);
	expect(search('slack code')).toEqual([]);
});

test('a category or status filter keeps the rows with a chosen value', () => {
	expect(
		names(filter_rows(rows, { ...none, categories: ['Code'] })),
	).toEqual(['Source repositories']);
	expect(
		names(
			filter_rows(rows, {
				...none,
				statuses: ['Needs attention', 'Not tested'],
			}),
		),
	).toEqual(['Team chat', 'Orders']);
	expect(
		names(
			filter_rows(rows, {
				query: 'team',
				categories: ['Code'],
				statuses: [],
			}),
		),
	).toEqual([]);
	expect(is_filtered({ ...none, statuses: ['Connected'] })).toBe(
		true,
	);
});

test('filter options list only the values in use, in a fixed order, with counts', () => {
	expect(status_options(rows)).toEqual([
		{ value: 'Needs attention', count: 1 },
		{ value: 'Not tested', count: 1 },
		{ value: 'Connected', count: 1 },
	]);
	expect(
		status_options(connection_rows([github, github], catalog)),
	).toEqual([{ value: 'Connected', count: 2 }]);

	const categories = category_options(rows);

	expect(categories.slice(0, 2)).toEqual([
		{ value: 'Code', count: 1 },
		{ value: 'Messaging', count: 1 },
	]);
	expect(categories.reduce((sum, one) => sum + one.count, 0)).toBe(3);
	expect(category_options([])).toEqual([]);
});

test('connections are counted by the catalogue entry they belong to', () => {
	expect(
		connected_counts(
			connection_rows([github, slack, slack], catalog),
		),
	).toEqual({ github: 1, slack: 2 });
});

test('the summary names the service, what the connection reaches and when it was tested', () => {
	const untested = { ...github, checked_at: null };

	expect(connection_summary(untested, rows[0]!.entry)).toBe(
		'GitHub · 1 repository',
	);
	expect(
		connection_summary(
			{ ...untested, config: { repositories: ['a/b', 'c/d'] } },
			rows[0]!.entry,
		),
	).toBe('GitHub · 2 repositories');
	expect(
		connection_summary({ ...untested, config: {} }, rows[0]!.entry),
	).toBe('GitHub · All repositories the token can access');
	expect(connection_summary(github, rows[0]!.entry)).toMatch(
		/^GitHub · 1 repository · Last tested .*2026/,
	);
});

test('an App connection’s summary says its repositories are chosen on GitHub', () => {
	const app = {
		...github,
		name: 'Werker (workspace)',
		config: { app: { id: 7, slug: 'werker-workspace' } },
		checked_at: null,
	};

	const [row] = connection_rows([app], catalog);

	expect(row?.entry.id).toBe('github-app');
	expect(connection_summary(app, row!.entry)).toBe(
		'GitHub App · The repositories chosen on GitHub',
	);
});

test('the summary leaves out a service name the connection already has and a preset service’s address', () => {
	// Slack's address is its preset's, so it is not shown.
	expect(
		connection_summary(
			{ ...slack, checked_at: null },
			rows[1]!.entry,
		),
	).toBe('Slack');
	expect(
		connection_summary(
			{ ...slack, name: 'Slack', checked_at: null },
			rows[1]!.entry,
		),
	).toBe('');
	// A service the user gave the address of shows that address.
	expect(connection_summary(own_api, rows[2]!.entry)).toContain(
		'https://orders.example.test/v1',
	);
});
