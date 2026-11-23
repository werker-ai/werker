import { connection_copy } from '#lib/messaging.js';
import type {
	ConnectionConfig,
	ManagedConnectionInput,
} from '@werkerai/domain';
import * as v from 'valibot';

const optional_text = (length: number) =>
	v.optional(v.pipe(v.string(), v.trim(), v.maxLength(length)), '');

/** Underscore-prefixed credentials are never echoed by remote form validation. */
export const connection_schema = v.pipe(
	v.object({
		id: optional_text(256),
		adapter: v.pipe(
			v.string(),
			v.nonEmpty(connection_copy.provider_required),
			v.maxLength(64),
		),
		name: optional_text(200),
		base_url: optional_text(2048),
		check_path: optional_text(2048),
		_key: optional_text(8192),
		auth: v.optional(
			v.picklist(['bearer', 'header', 'none']),
			'bearer',
		),
		header_name: optional_text(256),
		// The registry service a catalogue entry saves the connection as.
		service: optional_text(64),
		repositories: optional_text(8192),
	}),
	v.forward(
		v.check(
			(input) =>
				Boolean(input.id || input._key) ||
				(['http', 'mcp'].includes(input.adapter) &&
					input.auth === 'none'),
			connection_copy.key_required,
		),
		['_key'],
	),
	v.forward(
		v.check(
			(input) =>
				!['http', 'mcp'].includes(input.adapter) ||
				Boolean(input.base_url),
			connection_copy.url_required,
		),
		['base_url'],
	),
	v.forward(
		v.check((input) => {
			if (!input.base_url) return true;

			try {
				const url = new URL(input.base_url);

				return (
					['https:', 'http:'].includes(url.protocol) &&
					!url.username &&
					!url.password
				);
			} catch {
				return false;
			}
		}, connection_copy.url_invalid),
		['base_url'],
	),
	v.forward(
		v.check(
			(input) =>
				!['http', 'mcp'].includes(input.adapter) ||
				input.auth !== 'header' ||
				Boolean(input.header_name),
			connection_copy.header_required,
		),
		['header_name'],
	),
	v.forward(
		v.check(
			(input) =>
				input.adapter !== 'github' ||
				repository_names(input.repositories).every((name) =>
					/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(name),
				),
			connection_copy.repositories_invalid,
		),
		['repositories'],
	),
);

export const connection_id_schema = v.pipe(
	v.string(),
	v.nonEmpty(),
	v.maxLength(256),
);

function repository_names(value: string): string[] {
	return value
		.split(/[,\n]/)
		.map((name) => name.trim())
		.filter(Boolean);
}

/** Only the selected adapter's settings are sent to core. Empty edit keys retain the secret. */
export function managed_connection_input(
	input: v.InferOutput<typeof connection_schema>,
): ManagedConnectionInput {
	let config: ConnectionConfig = {};

	if (input.adapter === 'github') {
		config = { repositories: repository_names(input.repositories) };
	} else if (['http', 'mcp'].includes(input.adapter)) {
		config =
			input.auth === 'header'
				? { auth: input.auth, header_name: input.header_name }
				: { auth: input.auth };
	}

	if (input.adapter === 'http' && input.check_path) {
		config = { ...config, check_path: input.check_path };
	}

	if (input.adapter === 'http' && input.service) {
		config = { ...config, service: input.service };
	}

	let result: ManagedConnectionInput = {
		adapter: input.adapter,
		name: input.name || input.adapter,
		config,
	};

	if (input.id) result = { ...result, id: input.id };

	if (input.base_url)
		result = { ...result, base_url: input.base_url };

	if (input._key) result = { ...result, key: input._key };

	return result;
}
