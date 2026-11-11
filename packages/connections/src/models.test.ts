import {
	adapter_lists_models,
	adapter_offers_model,
	fetch_available_models,
} from '@werkerai/connections';
import type { JsonValue } from '@werkerai/domain';
import { afterEach, expect, test, vi } from 'vitest';

test('accepts a model in the adapter catalogue', () => {
	expect(adapter_offers_model('openai', 'gpt-5.6-luna')).toBe(true);
});

test('rejects a model the adapter does not list', () => {
	expect(adapter_offers_model('fireworks', 'gpt-5.6-luna')).toBe(
		false,
	);
});

test('rejects an unknown adapter', () => {
	expect(adapter_offers_model('nope', 'gpt-5.6-luna')).toBe(false);
});

test('checks classifier models separately from chat models', () => {
	expect(
		adapter_offers_model('typesafe', 'jev-latest', 'classifier'),
	).toBe(true);
	expect(adapter_offers_model('typesafe', 'jev-latest')).toBe(false);
	expect(
		adapter_offers_model('openai', 'gpt-5.6-luna', 'classifier'),
	).toBe(false);
});

afterEach(() => {
	vi.unstubAllGlobals();
});

const json = (body: JsonValue, status = 200) =>
	new Response(JSON.stringify(body), { status });

test('lists models only for adapters with a models endpoint', () => {
	expect(adapter_lists_models('openai')).toBe(true);
	expect(adapter_lists_models('docker-gvisor')).toBe(false);
});

test('follows pages and sends the key', async () => {
	const fetch_mock = vi
		.fn()
		.mockResolvedValueOnce(
			json({ data: [{ id: 'a' }], next_page_token: 'p2' }),
		)
		.mockResolvedValueOnce(json({ data: [{ id: 'b' }] }));

	vi.stubGlobal('fetch', fetch_mock);

	const ids = await fetch_available_models({
		adapter: 'fireworks',
		key: 'k',
	});

	expect(ids).toEqual(['a', 'b']);
	expect(fetch_mock.mock.calls[1]?.[0]).toBe(
		'https://api.fireworks.ai/inference/v1/models?page_token=p2',
	);
	expect(fetch_mock.mock.calls[0]?.[1]?.headers).toEqual({
		authorization: 'Bearer k',
	});
});

test('uses the connection base URL', async () => {
	const fetch_mock = vi.fn().mockResolvedValue(json({ data: [] }));
	vi.stubGlobal('fetch', fetch_mock);
	await fetch_available_models({
		adapter: 'openai',
		base_url: 'https://proxy.example/v1/',
		key: 'k',
	});
	expect(fetch_mock.mock.calls[0]?.[0]).toBe(
		'https://proxy.example/v1/models',
	);
});

test('reports the provider status and message on failure', async () => {
	vi.stubGlobal(
		'fetch',
		vi
			.fn()
			.mockResolvedValue(new Response('bad key', { status: 401 })),
	);
	await expect(
		fetch_available_models({ adapter: 'openai', key: 'k' }),
	).rejects.toThrow('openai models request failed (401): bad key');
});
