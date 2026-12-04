import {
	createModels,
	type AuthContext,
	type Credential,
	type CredentialInfo,
	type CredentialStore,
	type Provider,
} from '@earendil-works/pi-ai';
import { anthropicProvider } from '@earendil-works/pi-ai/providers/anthropic';
import { fireworksProvider } from '@earendil-works/pi-ai/providers/fireworks';
import { googleProvider } from '@earendil-works/pi-ai/providers/google';
import { groqProvider } from '@earendil-works/pi-ai/providers/groq';
import { mistralProvider } from '@earendil-works/pi-ai/providers/mistral';
import { openaiProvider } from '@earendil-works/pi-ai/providers/openai';
import { openrouterProvider } from '@earendil-works/pi-ai/providers/openrouter';
import { typesafeProvider } from '@earendil-works/pi-ai/providers/typesafe';
import { xaiProvider } from '@earendil-works/pi-ai/providers/xai';
import * as v from 'valibot';
import {
	endpoint,
	guarded_fetch,
	streaming_fetch,
} from './transport.ts';

// One page of a provider's models endpoint. Entries without a text id
// are skipped, and a missing or odd page token ends the listing.
const models_page = v.object({
	data: v.nullish(v.array(v.unknown())),
	next_page_token: v.fallback(v.string(), ''),
});

const listed_model = v.object({ id: v.string() });

/** A connection's adapter and its decrypted key. */
export type ModelConnection = {
	adapter: string;
	base_url?: string | null;
	key: string;
};

export type ModelType = 'chat' | 'classifier';

/** Provider factories by connection adapter name. */
const provider_for = new Map(
	Object.entries({
		openai: openaiProvider,
		anthropic: anthropicProvider,
		google: googleProvider,
		openrouter: openrouterProvider,
		mistral: mistralProvider,
		groq: groqProvider,
		xai: xaiProvider,
		fireworks: fireworksProvider,
		typesafe: typesafeProvider,
	}),
);

/** Implemented provider adapters that can be configured with an API key. */
export function model_adapters() {
	return [...provider_for.keys()];
}

/** Read-only credentials from Werker connections, keyed by provider. */
class ConnectionCredentials implements CredentialStore {
	#keys: Map<string, string>;
	constructor(keys: Map<string, string>) {
		this.#keys = keys;
	}
	async read(provider_id: string): Promise<Credential | undefined> {
		const key = this.#keys.get(provider_id);

		return key ? { type: 'api_key', key } : undefined;
	}
	async list(): Promise<readonly CredentialInfo[]> {
		return [...this.#keys.keys()].map((provider_id) => ({
			providerId: provider_id,
			type: 'api_key',
		}));
	}
	async modify(): Promise<Credential | undefined> {
		throw new Error('Connection credentials are read-only');
	}
	async delete(): Promise<void> {
		throw new Error('Connection credentials are read-only');
	}
}

/** pi-ai must not read provider keys from the environment itself. */
const no_ambient_auth: AuthContext = {
	env: async () => undefined,
	fileExists: async () => false,
};

/**
 * Whether the adapter's model catalogue lists this model of this type
 * (chat by default). Reads the built-in catalogue; no key or network
 * call is needed.
 */
export function adapter_offers_model(
	adapter: string,
	model_id: string,
	type: ModelType = 'chat',
) {
	const create = provider_for.get(adapter);

	if (!create) return false;
	const provider = create();

	const models =
		type === 'chat'
			? provider.getModels()
			: (provider.getAllModels?.() ?? []).filter(
					(model) => model.type === type,
				);

	return models.some((model) => model.id === model_id);
}

/**
 * Whether the adapter's catalogue says this chat model can be shown
 * images. False for a model it does not list.
 */
export function model_takes_images(
	adapter: string,
	model_id: string,
) {
	const create = provider_for.get(adapter);

	return (
		create?.()
			.getModels()
			.find((model) => model.id === model_id)
			?.input.includes('image') ?? false
	);
}

/**
 * A pi-ai model collection serving the given connections, one per
 * adapter. Keys come only from the connections.
 */
export function models_for(...connections: ModelConnection[]) {
	const keys = new Map<string, string>();

	const models = createModels({
		credentials: new ConnectionCredentials(keys),
		authContext: no_ambient_auth,
		identity: {
			attribution: { name: 'werker', url: 'https://werker.cloud' },
		},
	});

	for (const connection of connections) {
		if (keys.has(connection.adapter)) continue;

		const create = provider_for.get(connection.adapter);

		if (!create) {
			throw new Error(
				`No adapter implementation for ${connection.adapter}`,
			);
		}

		if (!connection.key) throw new Error('Connection has no key');
		keys.set(connection.adapter, connection.key);
		const provider: Provider = create();

		const base_url = connection.base_url
			? endpoint(connection.base_url).href.replace(/\/$/, '')
			: undefined;

		const origin = base_url
			? new URL(base_url).origin
			: adapter_origin(connection.adapter);

		const at_origin =
			(send: typeof fetch): typeof fetch =>
			(input, init) => {
				const url = new URL(
					input instanceof Request ? input.url : input,
				);

				if (url.origin !== origin || url.username || url.password)
					throw new Error(
						'Model request is outside the saved connection origin.',
					);

				return send(input, init);
			};

		const request = at_origin(streaming_fetch);

		const bound: Provider = {
			...provider,
			stream: (model, context, options) =>
				provider.stream(
					base_url ? { ...model, baseUrl: base_url } : model,
					context,
					Object.assign({}, options, { fetch: request }),
				),
			streamSimple: (model, context, options) =>
				provider.streamSimple(
					base_url ? { ...model, baseUrl: base_url } : model,
					context,
					{
						...options,
						fetch: request,
					},
				),
		};

		if (provider.classify)
			bound.classify = (model, context, options) =>
				provider.classify!(
					base_url ? { ...model, baseUrl: base_url } : model,
					context,
					{
						...options,
						fetch: at_origin(guarded_fetch),
					},
				);
		models.setProvider(bound);
	}

	return models;
}

/**
 * The origin of an adapter's API (for example `https://api.openai.com`),
 * from its model catalogue; undefined for an unknown adapter.
 */
export function adapter_origin(adapter: string) {
	const create = provider_for.get(adapter);

	if (!create) return undefined;
	const provider = create();

	const model = (
		provider.getAllModels?.() ?? provider.getModels()
	)[0];

	return model?.baseUrl ? new URL(model.baseUrl).origin : undefined;
}

/**
 * Where each adapter lists the models a key can use (OpenAI's
 * `GET /models` shape). pi-ai has no availability check for these
 * providers, and their catalogue base URLs are for chat requests.
 */
const model_list_urls = new Map([
	['openai', 'https://api.openai.com/v1/models'],
	['fireworks', 'https://api.fireworks.ai/inference/v1/models'],
]);

/** Whether Werker can ask this adapter which models a key can use. */
export function adapter_lists_models(adapter: string) {
	return model_list_urls.has(adapter);
}

/**
 * The model IDs the provider says this key can use, following pages.
 * A connection's base URL replaces the default endpoint's base. Throws
 * with a safe status message when the request fails; never follows redirects.
 */
export async function fetch_available_models(
	connection: ModelConnection,
	options: { signal?: AbortSignal } = {},
): Promise<string[]> {
	const default_url = model_list_urls.get(connection.adapter);

	if (!default_url) {
		throw new Error(`${connection.adapter} cannot list its models`);
	}

	const url = connection.base_url
		? `${endpoint(connection.base_url).href.replace(/\/+$/, '')}/models`
		: default_url;

	const ids: string[] = [];
	let page_token = '';

	// A provider that keeps returning pages is cut off, not followed forever.
	for (let page = 0; page < 20; page++) {
		const response = await guarded_fetch(
			page_token
				? `${url}?page_token=${encodeURIComponent(page_token)}`
				: url,
			{
				headers: { authorization: `Bearer ${connection.key}` },
				signal: options.signal ?? AbortSignal.timeout(15_000),
			},
		);

		let body: v.InferOutput<typeof models_page>;

		try {
			body = v.parse(models_page, await response.json());
		} catch {
			throw new Error('Invalid model listing response.');
		}

		for (const model of body.data ?? []) {
			if (v.is(listed_model, model)) ids.push(model.id);
		}

		page_token = body.next_page_token;

		if (!page_token) break;
	}

	return ids;
}

const bearer = (key: string) => ({ authorization: `Bearer ${key}` });

/**
 * A request that succeeds only with a usable key, for adapters whose
 * listed model IDs have not been matched against pi-ai's catalogue.
 * `base` is the provider's default API base, which a connection's base
 * URL replaces; `path` follows it.
 */
const key_checks = new Map([
	[
		'anthropic',
		{
			base: 'https://api.anthropic.com',
			path: '/v1/models?limit=1',
			headers: (key: string) => ({
				'x-api-key': key,
				'anthropic-version': '2023-06-01',
			}),
		},
	],
	[
		'google',
		{
			base: 'https://generativelanguage.googleapis.com/v1beta',
			path: '/models?pageSize=1',
			headers: (key: string) => ({ 'x-goog-api-key': key }),
		},
	],
	[
		'openrouter',
		{
			base: 'https://openrouter.ai/api/v1',
			path: '/key',
			headers: bearer,
		},
	],
	[
		'mistral',
		{
			base: 'https://api.mistral.ai',
			path: '/v1/models',
			headers: bearer,
		},
	],
	[
		'groq',
		{
			base: 'https://api.groq.com/openai/v1',
			path: '/models',
			headers: bearer,
		},
	],
	[
		'xai',
		{ base: 'https://api.x.ai/v1', path: '/models', headers: bearer },
	],
]);

/** Whether Werker can check this adapter's key without listing its models. */
export function adapter_checks_key(adapter: string) {
	return key_checks.has(adapter);
}

/**
 * Asks the provider whether it accepts this key. Throws with a safe
 * status message when it does not; never follows redirects.
 */
export async function check_model_key(
	connection: ModelConnection,
	options: { signal?: AbortSignal } = {},
): Promise<void> {
	const check = key_checks.get(connection.adapter);

	if (!check) {
		throw new Error(`${connection.adapter} has no key check`);
	}

	const base = connection.base_url
		? endpoint(connection.base_url).href.replace(/\/+$/, '')
		: check.base;

	const response = await guarded_fetch(`${base}${check.path}`, {
		headers: check.headers(connection.key),
		signal: options.signal ?? AbortSignal.timeout(15_000),
	});

	await response.body?.cancel();
}

/** An adapter's classifier model IDs from its catalogue; often none. */
export function adapter_classifier_models(adapter: string) {
	return adapter_classifiers(adapter).map((model) => model.id);
}

/**
 * An adapter's classifier models from its catalogue: ID, display name
 * and price per million input tokens (0 when the catalogue gives none).
 */
export function adapter_classifiers(adapter: string) {
	const create = provider_for.get(adapter);

	if (!create) return [];

	return (create().getAllModels?.() ?? [])
		.filter((model) => model.type === 'classifier')
		.map((model) => ({
			id: model.id,
			name: model.name || model.id,
			input_price: model.cost?.input ?? 0,
		}));
}

/**
 * The classifier a new connection serves classify@1 with when the
 * workspace has none: a set choice where the catalogue offers dozens
 * (OpenRouter: TypeSafe's Jev at its fixed version), else the
 * catalogue's first. Undefined for an adapter without classifiers.
 */
const preferred_classifier = new Map([
	['openrouter', 'typesafe/jev-1.14'],
]);

export function default_classifier_model(adapter: string) {
	const models = adapter_classifier_models(adapter);
	const preferred = preferred_classifier.get(adapter);

	return preferred && models.includes(preferred)
		? preferred
		: models[0];
}

/** An adapter's chat models from its catalogue: ID and display name. */
export function adapter_chat_models(adapter: string) {
	const create = provider_for.get(adapter);

	if (!create) return [];

	return create()
		.getModels()
		.map((model) => ({ id: model.id, name: model.name || model.id }));
}
