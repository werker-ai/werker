import { afterEach, expect, test, vi } from 'vitest';
import {
	dictation_adapter,
	dictation_models,
	mint_dictation_grant,
	parse_dictation_answer,
} from './dictation.ts';

afterEach(() => vi.unstubAllGlobals());

test('lists dictation models for the adapters given', () => {
	expect(dictation_models(['openai', 'fireworks'])).toEqual([
		{
			id: 'openai/gpt-live-transcribe',
			label: 'GPT-Live-Transcribe',
			adapter: 'openai',
		},
	]);
	expect(dictation_models(['fireworks'])).toEqual([]);
	expect(dictation_adapter('openai/gpt-live-transcribe')).toBe(
		'openai',
	);
	expect(dictation_adapter('openai/gpt-transcribe')).toBeUndefined();
});

test('mints a one-minute transcription credential with the connection key', async () => {
	const fetch_mock = vi.fn().mockResolvedValue(
		Response.json({
			value: 'ek_test',
			expires_at: 1_800_000_000,
			session: {},
		}),
	);

	vi.stubGlobal('fetch', fetch_mock);

	const grant = await mint_dictation_grant(
		{ adapter: 'openai', key: 'sk-real' },
		'openai/gpt-live-transcribe',
	);

	expect(grant).toEqual({
		adapter: 'openai',
		url: 'https://api.openai.com/v1/realtime/calls',
		client_secret: 'ek_test',
		expires_at: '2027-01-15T08:00:00.000Z',
	});

	const [url, init] = fetch_mock.mock.calls[0]!;

	expect(url).toBe(
		'https://api.openai.com/v1/realtime/client_secrets',
	);
	expect(init.headers.authorization).toBe('Bearer sk-real');
	expect(JSON.parse(init.body)).toEqual({
		expires_after: { anchor: 'created_at', seconds: 60 },
		session: {
			type: 'transcription',
			audio: {
				input: {
					transcription: { model: 'gpt-live-transcribe' },
					turn_detection: null,
				},
			},
		},
	});
});

test('refuses a model the adapter does not serve, and an answer without a credential', async () => {
	const fetch_mock = vi.fn().mockResolvedValue(Response.json({}));

	vi.stubGlobal('fetch', fetch_mock);
	await expect(
		mint_dictation_grant(
			{ adapter: 'fireworks', key: 'k' },
			'openai/gpt-live-transcribe',
		),
	).rejects.toThrow(
		'fireworks cannot serve openai/gpt-live-transcribe',
	);
	expect(fetch_mock).not.toHaveBeenCalled();
	await expect(
		mint_dictation_grant(
			{ adapter: 'openai', key: 'k' },
			'openai/gpt-live-transcribe',
		),
	).rejects.toThrow('The provider gave no dictation credential.');
});

test('reads a worker’s answer and nothing else', () => {
	const grant = {
		adapter: 'openai',
		url: 'https://api.openai.com/v1/realtime/calls',
		client_secret: 'ek_test',
		expires_at: '2027-01-15T08:00:00.000Z',
	};

	expect(parse_dictation_answer(JSON.stringify({ grant }))).toEqual({
		grant,
	});
	expect(parse_dictation_answer('{"error":"No key."}')).toEqual({
		error: 'No key.',
	});
	expect(
		parse_dictation_answer(
			JSON.stringify({ grant: { ...grant, adapter: 'other' } }),
		),
	).toBeUndefined();
	expect(parse_dictation_answer('not json')).toBeUndefined();
});
