import {
	adapter_checks_key,
	adapter_classifier_models,
	adapter_classifiers,
	adapter_lists_models,
	adapter_offers_model,
	adapter_origin,
	check_model_key,
	default_classifier_model,
	fetch_available_models,
	model_adapters,
	model_takes_images,
	models_for,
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

test('says from the catalogue whether a model takes images', () => {
	expect(model_takes_images('openai', 'gpt-5.6-luna')).toBe(true);
	expect(model_takes_images('groq', 'llama-3.1-8b-instant')).toBe(
		false,
	);
	expect(model_takes_images('openai', 'not-listed')).toBe(false);
	expect(model_takes_images('nope', 'gpt-5.6-luna')).toBe(false);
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

test('runtime models honor the configured endpoint and reject another origin', async () => {
	const fetch_mock = vi
		.fn()
		.mockResolvedValue(
			json({ answers: { check: { type: 'noul', noul: 1 } } }),
		);

	vi.stubGlobal('fetch', fetch_mock);

	const models = models_for({
		adapter: 'typesafe',
		base_url: 'https://proxy.example/v1',
		key: 'fixture-secret',
	});

	const model = models.getModelOfType(
		'classifier',
		'typesafe',
		'jev-latest',
	)!;

	const input = {
		state: { text: 'hello' },
		questions: {
			check: {
				type: 'bool' as const,
				instructions: 'Text?',
				criteria: { true: 'yes', false: 'no' },
			},
		},
	};

	expect((await models.classify(model, input)).stopReason).toBe(
		'stop',
	);
	expect(String(fetch_mock.mock.calls[0]?.[0])).toBe(
		'https://proxy.example/v1/systemone',
	);
	expect(fetch_mock.mock.calls[0]?.[1]?.redirect).toBe('error');

	const direct = models_for({
		adapter: 'typesafe',
		key: 'fixture-secret',
	});

	const rejected = await direct.classify(
		{ ...model, baseUrl: 'https://elsewhere.example' },
		input,
	);

	expect(rejected.stopReason).toBe('error');
	expect(rejected.errorMessage).not.toContain('fixture-secret');
	expect(fetch_mock).toHaveBeenCalledTimes(1);
});

test('malformed model responses do not expose upstream text', async () => {
	vi.stubGlobal(
		'fetch',
		vi.fn().mockResolvedValue(new Response('fixture-secret')),
	);
	await expect(
		fetch_available_models({
			adapter: 'openai',
			key: 'fixture-secret',
		}),
	).rejects.toThrow('Invalid model listing response.');
});

test('reports status without leaking upstream error text', async () => {
	vi.stubGlobal(
		'fetch',
		vi
			.fn()
			.mockResolvedValue(new Response('bad key', { status: 401 })),
	);
	await expect(
		fetch_available_models({ adapter: 'openai', key: 'k' }),
	).rejects.toThrow('Connection request failed (HTTP 401).');
});

test('checks a key without listing models, with each provider’s own header', async () => {
	const fetch_mock = vi
		.fn()
		.mockImplementation(async () => json({ data: [] }));

	vi.stubGlobal('fetch', fetch_mock);
	expect(adapter_checks_key('anthropic')).toBe(true);
	expect(adapter_checks_key('openai')).toBe(false);
	expect(adapter_lists_models('anthropic')).toBe(false);
	await check_model_key({ adapter: 'anthropic', key: 'k' });
	await check_model_key({ adapter: 'google', key: 'k' });
	await check_model_key({
		adapter: 'groq',
		base_url: 'https://proxy.example/v1/',
		key: 'k',
	});
	expect(
		fetch_mock.mock.calls.map((call) => [
			call[0],
			Object.keys(call[1]?.headers ?? {})[0],
		]),
	).toEqual([
		['https://api.anthropic.com/v1/models?limit=1', 'x-api-key'],
		[
			'https://generativelanguage.googleapis.com/v1beta/models?pageSize=1',
			'x-goog-api-key',
		],
		['https://proxy.example/v1/models', 'authorization'],
	]);
	fetch_mock.mockResolvedValueOnce(
		new Response('bad key', { status: 401 }),
	);
	await expect(
		check_model_key({ adapter: 'openrouter', key: 'k' }),
	).rejects.toThrow('Connection request failed (HTTP 401).');
});

test('every model adapter has a catalogue origin and a way to check its key', () => {
	for (const adapter of model_adapters()) {
		expect(adapter_origin(adapter), adapter).toMatch(/^https:/);
		expect(
			adapter_lists_models(adapter) ||
				adapter_checks_key(adapter) ||
				adapter === 'typesafe',
			adapter,
		).toBe(true);
	}
});

test('a new OpenRouter connection classifies with Jev 1.14, others with their first', () => {
	expect(default_classifier_model('openrouter')).toBe(
		'typesafe/jev-1.14',
	);
	expect(default_classifier_model('typesafe')).toBe(
		adapter_classifier_models('typesafe')[0],
	);
	expect(default_classifier_model('anthropic')).toBeUndefined();
	expect(
		adapter_classifiers('openrouter').find(
			(model) => model.id === 'typesafe/jev-1.14',
		)?.input_price,
	).toBeGreaterThan(0);
});
