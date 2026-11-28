import { service_copy } from '#lib/messaging.js';
import * as v from 'valibot';
import { expect, test } from 'vitest';
import {
	service_catalog,
	service_for,
	service_keywords,
	service_text,
	words_filter,
} from './connection-catalog.js';
import {
	connection_schema,
	managed_connection_input,
} from './connection-schemas.js';

const model_adapters = [
	'openai',
	'anthropic',
	'google',
	'openrouter',
	'mistral',
	'groq',
	'xai',
	'fireworks',
	'typesafe',
];

const catalog = service_catalog(model_adapters);

const entry = (id: string) => {
	const found = catalog.find((item) => item.id === id);

	if (!found) throw new Error(`No catalogue entry ${id}`);

	return found;
};

test('every entry has copy, a unique ID and an implemented adapter', () => {
	const ids = catalog.map((item) => item.id);
	expect(new Set(ids).size).toBe(ids.length);

	for (const item of catalog) {
		expect(Object.keys(service_copy)).toContain(item.id);
		expect([...model_adapters, 'github', 'http', 'mcp']).toContain(
			item.adapter,
		);
	}
});

test('every preset passes the shared form schema with only a credential added', () => {
	for (const item of catalog) {
		if (!item.preset) continue;

		const parsed = v.safeParse(connection_schema, {
			adapter: item.adapter,
			name: service_text(item).name,
			base_url: item.preset.base_url,
			auth: item.preset.auth,
			header_name: item.preset.header_name ?? '',
			check_path: item.preset.check_path ?? '',
			_key: item.preset.auth === 'none' ? '' : 'synthetic',
		});

		expect(parsed.success, item.id).toBe(true);

		if (parsed.success) {
			expect(managed_connection_input(parsed.output)).toMatchObject({
				adapter: item.adapter,
				base_url: item.preset.base_url,
				config: { auth: item.preset.auth },
			});
		}
	}
});

test('a saved connection maps back to the entry it was made from', () => {
	expect(
		service_for({ adapter: 'openai', base_url: null }, catalog).id,
	).toBe('openai');
	expect(
		service_for({ adapter: 'github', base_url: null }, catalog).id,
	).toBe('github');
	expect(
		service_for(
			{ adapter: 'http', base_url: 'https://slack.com/api/' },
			catalog,
		).id,
	).toBe('slack');
	expect(
		service_for(
			{ adapter: 'mcp', base_url: 'https://mcp.linear.app/mcp' },
			catalog,
		).id,
	).toBe('linear');
	expect(
		service_for(
			{ adapter: 'http', base_url: 'https://api.invalid/v1' },
			catalog,
		).id,
	).toBe('http');
	expect(
		service_for(
			{ adapter: 'mcp', base_url: 'https://mcp.invalid/tools' },
			catalog,
		).id,
	).toBe('mcp');
});

test('a GitHub connection is the App’s entry when it authenticates as an App, else the token’s', () => {
	expect(
		service_for(
			{
				adapter: 'github',
				base_url: null,
				config: { app: { id: 7, slug: 'werker-test' } },
			},
			catalog,
		).id,
	).toBe('github-app');
	expect(
		service_for(
			{ adapter: 'github', base_url: null, config: {} },
			catalog,
		).id,
	).toBe('github');
});

test('an adapter outside the catalogue is shown as a model provider by its ID', () => {
	const unknown = service_for(
		{ adapter: 'later', base_url: null },
		catalog,
	);

	expect(unknown.category).toBe('models');
	expect(service_text(unknown).name).toBe('later');
});

test('search matches every word across name, description, category and access', () => {
	const matches = (id: string, search: string) =>
		words_filter(id, search, service_keywords(entry(id)));

	expect(matches('slack', 'slack')).toBe(1);
	expect(matches('slack', 'MESSAGING api')).toBe(1);
	expect(matches('slack', 'slack mcp')).toBe(0);
	expect(matches('linear', 'issues')).toBe(1);
	expect(matches('linear', '')).toBe(1);
	// Not fuzzy: GitHub's description has the letters of "slack" in order.
	expect(matches('github', 'slack')).toBe(0);
});
