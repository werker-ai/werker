import {
	service_adapters,
	services as registry_services,
	type ConnectionCheck,
	type ManagedConnectionInput,
} from '@werkerai/domain';
import * as v from 'valibot';
import { mcp_list_tools } from './mcp.ts';

const repositories = v.array(
	v.pipe(
		v.string(),
		v.regex(
			/^[a-z\d](?:[a-z\d-]*[a-z\d])?\/(?!\.{1,2}$)[a-z\d_.-]+$/i,
		),
	),
);

/** Adapters whose connections an agent acts through. */
const services: readonly string[] = service_adapters;

const known_services = new Map<
	string,
	{
		readonly adapter: string;
		readonly base_url: string;
		readonly auth: string;
		readonly header_name?: string;
		readonly check_request?: {
			readonly method: string;
			readonly path: string;
			readonly body: Readonly<Record<string, string | number>>;
		};
	}
>(Object.entries(registry_services));

const is_service_adapter = (adapter: string) =>
	services.includes(adapter);

const refused = v.object({
	body: v.object({ ok: v.literal(false) }),
});

import {
	adapter_checks_key,
	adapter_lists_models,
	check_model_key,
	fetch_available_models,
	model_adapters,
	models_for,
} from './models.ts';
import {
	auth_headers,
	connection_endpoint,
	endpoint,
	relative_path,
	service_request,
	type ServiceTransport,
} from './transport.ts';

/** Configuration only: omitted credentials on edit are resolved by core. */
export function validate_connection_setup(
	input: ManagedConnectionInput,
): void {
	if (![...model_adapters(), ...services].includes(input.adapter))
		throw new TypeError('Choose a supported connection adapter.');

	if (!input.name?.trim())
		throw new TypeError('Enter a connection name.');

	if (
		input.key !== undefined &&
		(!input.key.trim() ||
			/[\r\n]/.test(input.key) ||
			input.key.includes('\0'))
	)
		throw new TypeError('Enter a valid credential.');
	const config = input.config ?? {};

	if (
		Object.keys(config).some(
			(key) =>
				![
					'auth',
					'header_name',
					'repositories',
					'check_path',
					'service',
				].includes(key),
		)
	)
		throw new TypeError('Unsupported connection configuration.');

	if (
		config.auth !== undefined &&
		!['bearer', 'header', 'none'].includes(config.auth)
	)
		throw new TypeError(
			'Choose bearer, header or no authentication.',
		);

	if (
		config.repositories !== undefined &&
		(input.adapter !== 'github' ||
			!v.is(repositories, config.repositories))
	)
		throw new TypeError(
			'Use GitHub repository names in owner/repo form.',
		);

	if (
		input.adapter === 'github' ||
		model_adapters().includes(input.adapter)
	) {
		if (
			(config.auth && config.auth !== 'bearer') ||
			config.header_name
		)
			throw new TypeError('This adapter uses bearer authentication.');
	}

	// A connection that says which registry service it is must be that
	// service: its endpoint and how it takes the credential.
	if (config.service !== undefined) {
		const service = known_services.get(config.service);

		if (
			!service ||
			service.adapter !== input.adapter ||
			service.base_url !== input.base_url ||
			service.auth !== (config.auth ?? 'bearer') ||
			service.header_name !== config.header_name
		)
			throw new TypeError(
				'This connection does not match the service it names.',
			);
	}

	if (config.check_path !== undefined) {
		if (input.adapter !== 'http')
			throw new TypeError(
				'A check path is only supported for HTTP API connections.',
			);
		relative_path(config.check_path);
	}

	if (config.header_name && config.auth !== 'header')
		throw new TypeError(
			'A custom header requires header authentication.',
		);
	// Header names are validated even while an edit retains the saved credential.
	auth_headers({
		adapter: input.adapter,
		config,
		key: input.key ?? 'validation-placeholder',
	});

	if (is_service_adapter(input.adapter))
		connection_endpoint({ ...input, config });
	else if (input.base_url) endpoint(input.base_url);
}

type KeyedTransport = ServiceTransport & { key: string };

/**
 * TypeSafe has no model listing endpoint. One small classification
 * checks access.
 */
async function check_classifier(
	connection: KeyedTransport,
	signal: AbortSignal | undefined,
): Promise<ConnectionCheck> {
	const models = models_for(connection);

	const model = models.getModelOfType(
		'classifier',
		'typesafe',
		'jev-latest',
	);

	if (!model)
		return {
			ok: false,
			message: 'The classifier model is unavailable.',
		};

	const result = await models.classify(
		model,
		{
			state: { text: 'Connection check' },
			questions: {
				check: {
					type: 'bool',
					instructions: 'Is there text?',
					criteria: { true: 'Text is present', false: 'No text' },
				},
			},
		},
		{ signal: signal ?? AbortSignal.timeout(15_000) },
	);

	if (result.stopReason !== 'stop')
		return {
			ok: false,
			message:
				'The model connection check failed. Check the endpoint and credentials.',
		};

	return { ok: true, message: 'Connection check succeeded.' };
}

/**
 * Checks a model connection the way its adapter allows: by listing its
 * models, by asking whether the key is accepted, or by classifying.
 */
async function check_model(
	connection: ServiceTransport,
	signal: AbortSignal | undefined,
): Promise<ConnectionCheck> {
	if (!connection.key)
		return { ok: false, message: 'A credential is required.' };

	const keyed = { ...connection, key: connection.key };

	if (adapter_lists_models(connection.adapter)) {
		const models = await fetch_available_models(
			keyed,
			signal ? { signal } : {},
		);

		return {
			ok: true,
			message: `Connected. ${models.length} models available.`,
		};
	}

	if (adapter_checks_key(connection.adapter)) {
		await check_model_key(keyed, signal ? { signal } : {});

		return { ok: true, message: 'Connection check succeeded.' };
	}

	return check_classifier(keyed, signal);
}

/** Reads the user, then every selected repository. Throws on a failure. */
async function check_github(
	connection: ServiceTransport,
	signal: AbortSignal | undefined,
) {
	await service_request(
		{ ...connection, config: {} },
		{ method: 'GET', path: '/user' },
		signal,
	);

	for (const repository of connection.config.repositories ?? []) {
		await service_request(
			connection,
			{ method: 'GET', path: `/repos/${repository}` },
			signal,
		);
	}
}

/** Sends the HTTP connection's check request. Throws on a failure. */
async function check_http(
	connection: ServiceTransport,
	signal: AbortSignal | undefined,
): Promise<ConnectionCheck> {
	// A registry service with no GET that tests a credential
	// names the request that does.
	const response = await service_request(
		connection,
		known_services.get(connection.config.service ?? '')
			?.check_request ?? {
			method: 'GET',
			path: connection.config.check_path ?? '',
		},
		signal,
	);

	// Slack and similar APIs answer HTTP 200 with `ok: false` for a
	// rejected credential, so the status alone would pass it.
	if (v.is(refused, response)) {
		return {
			ok: false,
			message:
				'The service rejected this request. Check the credential and its permissions.',
		};
	}

	return {
		ok: true,
		message:
			'HTTP endpoint responded successfully. Application-specific permissions are not verified.',
	};
}

/** Checks expose only our own messages, never upstream text or credentials. */
export async function check_connection(
	connection: ServiceTransport,
	signal?: AbortSignal,
): Promise<ConnectionCheck> {
	try {
		const { base_url, ...rest } = connection;
		const setup = { ...rest, name: connection.adapter };
		validate_connection_setup(
			base_url ? { ...setup, base_url } : setup,
		);

		if (model_adapters().includes(connection.adapter))
			return await check_model(connection, signal);

		if (connection.adapter === 'http')
			return await check_http(connection, signal);

		if (connection.adapter === 'github')
			await check_github(connection, signal);
		else if (connection.adapter === 'mcp')
			await mcp_list_tools(connection, signal);

		return { ok: true, message: 'Connection check succeeded.' };
	} catch {
		return {
			ok: false,
			message:
				'Connection check failed. Check the endpoint, credentials and access permissions.',
		};
	}
}
