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

/** The parts of a connection needed to reach its provider. */
export type ModelConnection = {
	adapter: string;
	base_url?: string | null;
	secret_ref?: string | null;
};

const providers = {
	openai: openaiProvider,
	fireworks: fireworksProvider,
} as const;

/**
 * Resolves a connection's secret. "env:NAME" is a spike shortcut for a
 * stored, encrypted secret.
 */
function resolve_secret(
	ref: string | null | undefined,
): string | undefined {
	if (!ref) return undefined;
	if (ref.startsWith('env:')) return process.env[ref.slice(4)];
	throw new Error(`Unsupported secret reference: ${ref}`);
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
		return [...this.#keys.keys()].map((providerId) => ({
			providerId,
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
 * A pi-ai model collection serving one connection. The classifier is
 * an operator capability here, resolved the same way.
 */
export function models_for(connection: ModelConnection) {
	const create =
		providers[connection.adapter as keyof typeof providers];
	if (!create) {
		throw new Error(
			`No adapter implementation for ${connection.adapter}`,
		);
	}
	const keys = new Map<string, string>();
	const key = resolve_secret(connection.secret_ref);
	if (!key) throw new Error(`Connection secret is not available`);
	keys.set(connection.adapter, key);
	const classifier_key = resolve_secret('env:TYPESAFE_API_KEY');
	if (classifier_key) keys.set('typesafe', classifier_key);

	const models = createModels({
		credentials: new ConnectionCredentials(keys),
		authContext: no_ambient_auth,
		identity: {
			attribution: { name: 'werker', url: 'https://werker.cloud' },
		},
	});
	models.setProvider(create());
	models.setProvider(typesafeProvider());
	return models;
}
