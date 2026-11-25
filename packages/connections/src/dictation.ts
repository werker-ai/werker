import type {
	DictationAnswer,
	DictationGrant,
	DictationModel,
} from '@werkerai/domain';
import * as v from 'valibot';
import type { ModelConnection } from './models.ts';
import { endpoint, guarded_fetch } from './transport.ts';

/**
 * Live transcription models Werker can connect a browser to, by
 * adapter. pi-ai's catalogue has no speech models, so they are listed
 * here. Fireworks is absent: its streaming transcription endpoints
 * answered 503 on 2026-11-24.
 */
const live_models = [
	{
		adapter: 'openai',
		model: 'gpt-live-transcribe',
		label: 'GPT-Live-Transcribe',
		base: 'https://api.openai.com/v1',
	},
] as const;

/** How long a minted credential can start a session. */
const grant_seconds = 60;

// OpenAI's `POST /realtime/client_secrets` answer; `expires_at` is in
// seconds since 1970.
const client_secret = v.object({
	value: v.pipe(v.string(), v.minLength(1)),
	expires_at: v.number(),
});

const found = (id: string) =>
	live_models.find(
		(entry) => `${entry.adapter}/${entry.model}` === id,
	);

/** The dictation models these adapters offer; all of them by default. */
export function dictation_models(
	adapters?: readonly string[],
): DictationModel[] {
	return live_models.flatMap((entry) =>
		!adapters || adapters.includes(entry.adapter)
			? [
					{
						id: `${entry.adapter}/${entry.model}`,
						label: entry.label,
						adapter: entry.adapter,
					},
				]
			: [],
	);
}

// A worker's answer as it travels in a notification.
const dictation_answer = v.union([
	v.object({ error: v.string() }),
	v.object({
		grant: v.object({
			adapter: v.literal('openai'),
			url: v.string(),
			client_secret: v.string(),
			expires_at: v.string(),
		}),
	}),
]);

/** A worker's answer from a notification's text; undefined when it is not one. */
export function parse_dictation_answer(
	text: string,
): DictationAnswer | undefined {
	let json: unknown;

	try {
		json = JSON.parse(text);
	} catch {
		return undefined;
	}

	const parsed = v.safeParse(dictation_answer, json);

	return parsed.success ? parsed.output : undefined;
}

/** The adapter a dictation model belongs to; undefined when unknown. */
export function dictation_adapter(model_id: string) {
	return found(model_id)?.adapter;
}

/**
 * Asks the provider for a credential a browser can hold: it starts
 * live transcription sessions with this model for a minute and cannot
 * do anything else with the connection's key. Throws with a safe
 * status message when the request fails; never follows redirects.
 */
export async function mint_dictation_grant(
	connection: ModelConnection,
	model_id: string,
	options: { signal?: AbortSignal } = {},
): Promise<DictationGrant> {
	const entry = found(model_id);

	if (!entry || entry.adapter !== connection.adapter) {
		throw new Error(`${connection.adapter} cannot serve ${model_id}`);
	}

	const base = connection.base_url
		? endpoint(connection.base_url).href.replace(/\/+$/, '')
		: entry.base;

	const response = await guarded_fetch(
		`${base}/realtime/client_secrets`,
		{
			method: 'POST',
			headers: {
				authorization: `Bearer ${connection.key}`,
				'content-type': 'application/json',
			},
			body: JSON.stringify({
				expires_after: {
					anchor: 'created_at',
					seconds: grant_seconds,
				},
				session: {
					type: 'transcription',
					audio: {
						input: {
							transcription: { model: entry.model },
							// This model has no server-side turn detection.
							turn_detection: null,
						},
					},
				},
			}),
			signal: options.signal ?? AbortSignal.timeout(15_000),
		},
	);

	const answer = v.safeParse(client_secret, await response.json());

	if (!answer.success) {
		throw new Error('The provider gave no dictation credential.');
	}

	return {
		adapter: entry.adapter,
		url: `${base}/realtime/calls`,
		client_secret: answer.output.value,
		expires_at: new Date(
			answer.output.expires_at * 1000,
		).toISOString(),
	};
}
