import {
	createModels,
	type AuthContext,
	type Credential,
	type CredentialInfo,
	type CredentialStore,
} from '@earendil-works/pi-ai';
import { fireworksProvider } from '@earendil-works/pi-ai/providers/fireworks';
import { openaiProvider } from '@earendil-works/pi-ai/providers/openai';
import { typesafeProvider } from '@earendil-works/pi-ai/providers/typesafe';

/** A connection's adapter and its decrypted key. */
export type ModelConnection = {
	adapter: string;
	base_url?: string | null;
	key: string;
};

export type ModelType = 'chat' | 'classifier';

const providers = {
	openai: openaiProvider,
	fireworks: fireworksProvider,
	typesafe: typesafeProvider,
} as const;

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
	const create = providers[adapter as keyof typeof providers];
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
		const create =
			providers[connection.adapter as keyof typeof providers];
		if (!create) {
			throw new Error(
				`No adapter implementation for ${connection.adapter}`,
			);
		}
		if (!connection.key) throw new Error('Connection has no key');
		keys.set(connection.adapter, connection.key);
		models.setProvider(create());
	}
	return models;
}

/**
 * The origin of an adapter's API (for example `https://api.openai.com`),
 * from its model catalogue; undefined for an unknown adapter.
 */
export function adapter_origin(adapter: string) {
	const create = providers[adapter as keyof typeof providers];
	if (!create) return undefined;
	const provider = create();
	const model = (
		provider.getAllModels?.() ?? provider.getModels()
	)[0];
	return model?.baseUrl ? new URL(model.baseUrl).origin : undefined;
}

/** An adapter's chat models from its catalogue: ID and display name. */
export function adapter_chat_models(adapter: string) {
	const create = providers[adapter as keyof typeof providers];
	if (!create) return [];
	return create()
		.getModels()
		.map((model) => ({ id: model.id, name: model.name || model.id }));
}
