import {
	createModels,
	type AuthContext,
	type Credential,
	type CredentialInfo,
	type CredentialStore,
} from '@earendil-works/pi-ai';
import { fireworksProvider } from '@earendil-works/pi-ai/providers/fireworks';
import { openaiProvider } from '@earendil-works/pi-ai/providers/openai';

/** A connection's adapter and its decrypted key. */
export type ModelConnection = {
	adapter: string;
	base_url?: string | null;
	key: string;
};

const providers = {
	openai: openaiProvider,
	fireworks: fireworksProvider,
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
 * Whether the adapter's model catalogue lists this chat model. Reads
 * the built-in catalogue; no key or network call is needed.
 */
export function adapter_offers_model(
	adapter: string,
	model_id: string,
) {
	const create = providers[adapter as keyof typeof providers];
	if (!create) return false;
	return create()
		.getModels()
		.some((model) => model.id === model_id);
}

/** A pi-ai model collection serving one connection. */
export function models_for(connection: ModelConnection) {
	const create =
		providers[connection.adapter as keyof typeof providers];
	if (!create) {
		throw new Error(
			`No adapter implementation for ${connection.adapter}`,
		);
	}
	if (!connection.key) throw new Error('Connection has no key');
	const keys = new Map([[connection.adapter, connection.key]]);

	const models = createModels({
		credentials: new ConnectionCredentials(keys),
		authContext: no_ambient_auth,
		identity: {
			attribution: { name: 'werker', url: 'https://werker.cloud' },
		},
	});
	models.setProvider(create());
	return models;
}
