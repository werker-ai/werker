import type {
	CapabilityBinding,
	CapabilityRef,
	Connection,
} from '@werkerai/domain';
import type { Tool, ToolHandler } from './tool-registry.ts';

/**
 * Code that serves one capability version through one adapter, such
 * as a classifier behind a particular provider's API.
 */
export type CapabilityImplementation = CapabilityRef & {
	readonly adapter: string;
	readonly description: string;
	create(context: {
		connection: Connection;
		secret: string | undefined;
		/** The bound model, for model capabilities. */
		model_id: string | undefined;
	}): ToolHandler;
};

export type ResolveSecret = (
	ref: string,
) => Promise<string | undefined>;

/**
 * Turns the operator's bindings into tools. Programs only ever see the
 * tools; which provider serves each one stays in configuration.
 */
export async function bind_capabilities(input: {
	bindings: readonly CapabilityBinding[];
	connections: readonly Connection[];
	implementations: readonly CapabilityImplementation[];
	resolve_secret: ResolveSecret;
}): Promise<Tool[]> {
	const connections = new Map(
		input.connections.map((connection) => [
			connection.id,
			connection,
		]),
	);

	return Promise.all(
		input.bindings.map(async (binding) => {
			const connection = connections.get(binding.connection_id);

			if (!connection) {
				throw new Error(
					`${binding.name}@${binding.version}: unknown connection ${binding.connection_id}`,
				);
			}

			const implementation = input.implementations.find(
				(candidate) =>
					candidate.name === binding.name &&
					candidate.version === binding.version &&
					candidate.adapter === connection.adapter,
			);

			if (!implementation) {
				throw new Error(
					`${binding.name}@${binding.version}: no implementation for adapter ${connection.adapter}`,
				);
			}

			const secret = connection.secret_ref
				? await input.resolve_secret(connection.secret_ref)
				: undefined;

			return {
				name: binding.name,
				version: binding.version,
				description: implementation.description,
				run: implementation.create({
					connection,
					secret,
					model_id: binding.model_id,
				}),
			};
		}),
	);
}
