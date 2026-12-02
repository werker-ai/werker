import {
	adapter_chat_models,
	adapter_lists_models,
	adapter_offers_model,
	default_classifier_model,
	model_adapters,
	parse_master_key,
	parse_seal_public_key,
	sandbox_adapters,
	seal_public_key,
	seal_secret,
	secret_context,
} from '@werkerai/connections';
import {
	insert_connection,
	list_allowed_models,
	list_capability_bindings,
	list_connection_models,
	list_connection_summaries,
	list_connections,
	read_instance_settings,
	replace_allowed_models,
	request_models_check,
	upsert_capability_binding,
} from '@werkerai/db';
import type {
	CapabilityKey,
	RunModel,
	WorkspaceModel,
	WorkspaceModels,
} from '@werkerai/domain';
import {
	adapter_tools,
	configured_tools,
	ready_abilities,
	run_tools,
	tool_label,
} from '@werkerai/rules';
import { randomUUID } from 'node:crypto';
import type { Database } from '../database.ts';

/** Decodes the install's master key (`WERKER_SECRET_KEY`). */
export function read_master_key(encoded: string | undefined) {
	return parse_master_key(encoded);
}

/**
 * The key the web app encrypts credentials with. It can seal but not
 * open: only a process holding the master key (the worker) can read a
 * stored credential. An install gives the web app the public key alone
 * (`WERKER_SEAL_PUBLIC_KEY`); in development, where web and worker
 * share one `.env`, it is derived from `WERKER_SECRET_KEY`.
 */
export function read_seal_key(
	public_key: string | undefined,
	development_master_key?: string,
) {
	return parse_seal_public_key(
		public_key ||
			(development_master_key
				? seal_public_key(parse_master_key(development_master_key))
				: undefined),
	);
}

/** The public sealing key that belongs to a master key, base64. */
export function master_key_seal_public_key(
	encoded: string | undefined,
) {
	return seal_public_key(parse_master_key(encoded));
}

/**
 * Adds a connection for a workspace. The key is encrypted with the master
 * key before it leaves this process; the database stores only the
 * sealed value.
 */
export function add_connection(
	db: Database,
	workspace_id: string,
	input: {
		adapter: string;
		/** Omitted for a connection that needs no key, such as a sandbox host reached over SSH. */
		key?: string | undefined;
		base_url?: string | undefined;
		master_key: Buffer;
	},
) {
	const key = input.key?.trim();

	if (input.key !== undefined && !key) {
		throw new TypeError('The key is empty.');
	}

	const secret_id = randomUUID();

	return insert_connection(db, workspace_id, {
		adapter: input.adapter,
		base_url: input.base_url ?? null,
		secret: key
			? {
					id: secret_id,
					sealed: seal_secret(
						input.master_key,
						key,
						secret_context(workspace_id, secret_id),
					),
				}
			: null,
	});
}

export { model_adapters };

/** Adds an implemented model provider, with a required API key. */
export function add_provider_connection(
	db: Database,
	workspace_id: string,
	input: { adapter: string; key: string; master_key: Buffer },
) {
	if (!model_adapters().includes(input.adapter)) {
		throw new TypeError('Unknown model provider.');
	}

	return add_connection(db, workspace_id, input);
}

/**
 * Capabilities Werker can bind: model capabilities name the model type
 * they need; others name the adapters that can serve them.
 */
const bindable = new Map<
	string,
	| { model_type: 'classifier'; adapters?: undefined }
	| { model_type?: undefined; adapters: readonly string[] }
>(
	Object.entries({
		'classify@1': { model_type: 'classifier' },
		'shell@1': { adapters: Object.keys(sandbox_adapters) },
		// Every capability the registry lists, and no other.
	} satisfies Record<
		CapabilityKey,
		{ model_type: 'classifier' } | { adapters: readonly string[] }
	>),
);

/**
 * Serves a capability (for example `classify@1` or `shell@1`) for a
 * workspace through one of its connections, and for model capabilities
 * that connection's model.
 */
export async function bind_capability(
	db: Database,
	workspace_id: string,
	input: {
		capability: string;
		connection_id: string;
		model_id?: string | undefined;
	},
) {
	const rule = bindable.get(input.capability);

	if (!rule) {
		throw new TypeError(
			`Unknown capability ${input.capability}; known: ${[...bindable.keys()].join(', ')}.`,
		);
	}

	const connection = (await list_connections(db, workspace_id)).find(
		(candidate) => candidate.id === input.connection_id,
	);

	if (!connection) throw new TypeError('Unknown connection.');

	if (rule.model_type) {
		if (
			!input.model_id ||
			!adapter_offers_model(
				connection.adapter,
				input.model_id,
				rule.model_type,
			)
		) {
			throw new TypeError(
				`The ${connection.adapter} connection has no ${rule.model_type} model ${input.model_id ?? '(none given)'}.`,
			);
		}
	} else if (!rule.adapters.includes(connection.adapter)) {
		throw new TypeError(
			`${input.capability} needs one of: ${rule.adapters.join(', ')}.`,
		);
	}

	const [name, version] = input.capability.split('@');

	const binding = { name, version, connection_id: connection.id };

	await upsert_capability_binding(
		db,
		workspace_id,
		rule.model_type
			? { ...binding, model_id: input.model_id }
			: binding,
	);
}

/**
 * Serves `classify@1` through a new connection when the workspace has no
 * classifier yet and the adapter's catalogue offers one. An existing
 * binding is never replaced. Returns the model bound, if any.
 */
export async function bind_default_classifier(
	db: Database,
	workspace_id: string,
	connection: { id: string; adapter: string },
) {
	const model_id = default_classifier_model(connection.adapter);

	if (!model_id) return undefined;

	const bound = (
		await list_capability_bindings(db, workspace_id)
	).some(
		(binding) =>
			binding.name === 'classify' && binding.version === '1',
	);

	if (bound) return undefined;

	await bind_capability(db, workspace_id, {
		capability: 'classify@1',
		connection_id: connection.id,
		model_id,
	});

	return model_id;
}

/**
 * The workspace's connections for display: adapter, base URL, when added,
 * and the capabilities each serves. Never keys.
 */
export async function list_workspace_connections(
	db: Database,
	workspace_id: string,
) {
	const connections = await list_connection_summaries(
		db,
		workspace_id,
	);

	return connections.map((connection) => ({
		...connection,
		capabilities: [
			...connection.capabilities,
			...adapter_tools(connection.adapter).map(tool_label),
		],
	}));
}

/**
 * The tools the workspace's setup adds to a run outside a factory, and
 * the abilities such a run has: one answer for the composer, the
 * factory forms and the generation check.
 */
export async function list_workspace_tools(
	db: Database,
	workspace_id: string,
) {
	const [connections, settings] = await Promise.all([
		list_connection_summaries(db, workspace_id),
		read_instance_settings(db),
	]);

	const facts = {
		// A summary names its bindings as `name@version`.
		bound: connections.flatMap((connection) =>
			connection.capabilities.map(
				(capability) => capability.split('@')[0] ?? '',
			),
		),
		adapters: connections.map((connection) => connection.adapter),
		sandbox: settings.sandbox_host
			? {
					network: settings.sandbox_network,
					key_references:
						sandbox_adapters[settings.sandbox_adapter].key_references,
					provider_git:
						sandbox_adapters[settings.sandbox_adapter].provider_git,
				}
			: null,
	};

	const tools = configured_tools(facts);

	return {
		tools,
		/** Each tool as `name@version`, for display. */
		labels: tools.map(tool_label),
		abilities: ready_abilities(
			run_tools(facts),
			facts.sandbox,
			connections.map((connection) => connection.config.service),
		),
	};
}

/**
 * Every chat model the workspace's connections offer, oldest connection
 * first, with whether its provider says the key can use it and whether
 * the workspace allows it. A model offered twice is listed once, under
 * the first connection that can use it.
 */
export async function list_workspace_models(
	db: Database,
	workspace_id: string,
): Promise<WorkspaceModels> {
	const [connections, allowed_ids] = await Promise.all([
		list_connection_models(db, workspace_id),
		list_allowed_models(db, workspace_id),
	]);

	const restricted = allowed_ids.length > 0;
	const allowed = new Set(allowed_ids);
	const models = new Map<string, WorkspaceModel>();

	for (const connection of connections) {
		// No models from a check that worked: availability is unknown.
		const available = connection.model_ids.length
			? new Set(connection.model_ids)
			: null;

		for (const model of adapter_chat_models(connection.adapter)) {
			const entry: WorkspaceModel = {
				id: model.id,
				label: model.name,
				adapter: connection.adapter,
				connection_id: connection.id,
				available: available ? available.has(model.id) : null,
				allowed: !restricted || allowed.has(model.id),
			};

			const earlier = models.get(model.id);

			if (
				!earlier ||
				(earlier.available === false && entry.available !== false)
			) {
				models.set(model.id, entry);
			}
		}
	}

	return {
		checks: connections
			.filter((connection) =>
				adapter_lists_models(connection.adapter),
			)
			.map((connection) => ({
				connection_id: connection.id,
				adapter: connection.adapter,
				checked_at: connection.models_checked_at,
				error: connection.models_check_error,
			})),
		models: [...models.values()],
		restricted,
	};
}

/** Whether a run may use this model: not known unavailable, and allowed. */
export const usable_run_model = (model: WorkspaceModel) =>
	model.available !== false && model.allowed;

/**
 * The models a run can use: offered by a connection, available to its
 * key (or not yet checked) and allowed by the workspace.
 */
export async function list_run_models(
	db: Database,
	workspace_id: string,
): Promise<RunModel[]> {
	const { models } = await list_workspace_models(db, workspace_id);

	return models
		.filter(usable_run_model)
		.map(({ id, label, adapter }) => ({ id, label, adapter }));
}

/** The connection a run with this model uses, or why it cannot run. */
export async function run_model_connection(
	db: Database,
	workspace_id: string,
	model_id: string,
) {
	const { models } = await list_workspace_models(db, workspace_id);

	return model_connection(models, model_id);
}

/** Resolves a member against the same model list as the rest of its team. */
export function model_connection(
	models: readonly WorkspaceModel[],
	model_id: string,
) {
	const model = models.find((candidate) => candidate.id === model_id);

	if (!model)
		throw new TypeError(`No connection offers model ${model_id}.`);

	if (model.available === false) {
		throw new TypeError(
			`The ${model.adapter} key cannot use model ${model_id}.`,
		);
	}

	if (!model.allowed) {
		throw new TypeError(
			`Model ${model_id} is not allowed in this workspace.`,
		);
	}

	return model.connection_id;
}

/**
 * Sets the models the workspace allows. Each must be offered and not
 * known to be unavailable; an empty list is refused (use
 * `allow_all_models`).
 */
export async function set_allowed_models(
	db: Database,
	workspace_id: string,
	model_ids: readonly string[],
) {
	if (!model_ids.length) {
		throw new TypeError('Allow at least one model, or allow all.');
	}

	const { models } = await list_workspace_models(db, workspace_id);

	for (const id of model_ids) {
		const model = models.find((candidate) => candidate.id === id);

		if (!model || model.available === false) {
			throw new TypeError(
				`Model ${id} is not available to this workspace.`,
			);
		}
	}

	await replace_allowed_models(db, workspace_id, model_ids);
}

/** Allows every available model again. */
export function allow_all_models(db: Database, workspace_id: string) {
	return replace_allowed_models(db, workspace_id, []);
}

/** Asks workers to check the workspace's models with each provider now. */
export function check_models(db: Database, workspace_id: string) {
	return request_models_check(db, workspace_id);
}
