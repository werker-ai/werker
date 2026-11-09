/**
 * Where an external service is reached. `adapter` names the code that
 * talks to it (for example an OpenAI-compatible API); the operator
 * creates connections, so the set of adapters is open.
 */
export type Connection = {
	readonly id: string;
	readonly adapter: string;
	readonly base_url?: string;
	/** Reference to a stored secret, never the secret itself. */
	readonly secret_ref?: string;
};

/** A capability contract owned by Werker, identified by name and version. */
export type CapabilityRef = {
	readonly name: string;
	readonly version: string;
};

/** What a program can see about a callable tool. */
export type ToolDescriptor = CapabilityRef & {
	readonly description: string;
};

/** Operator choice: serve this capability through this connection. */
export type CapabilityBinding = CapabilityRef & {
	readonly connection_id: string;
	/** The connection's model that serves it, for model capabilities. */
	readonly model_id?: string;
};

/** A tenant's connection for display: never its key. */
export type ConnectionSummary = {
	readonly id: string;
	readonly adapter: string;
	readonly base_url: string | null;
	readonly created_at: string;
	/** Capabilities it serves, as `name@version`. */
	readonly capabilities: readonly string[];
};
