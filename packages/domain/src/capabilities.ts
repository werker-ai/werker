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

/** Non-secret settings for a managed connection. */
export type ConnectionConfig = {
	readonly auth?: 'bearer' | 'header' | 'none';
	readonly header_name?: string;
	/** Relative HTTP API path used for the connection's GET check. */
	readonly check_path?: string;
	/** Empty means every repository accessible to the GitHub token. */
	readonly repositories?: readonly string[];
	/**
	 * The registry service the connection was made from (`services` in
	 * registry.ts), which says what the connection can do.
	 */
	readonly service?: string;
	/**
	 * The GitHub App a `github` connection authenticates as. Its
	 * credential is then the App's private key, which the worker turns
	 * into a one-hour installation token for each use.
	 */
	readonly app?: GitHubAppRef;
};

/** A GitHub App Werker registered: its ID and the slug in its URLs. */
export type GitHubAppRef = {
	readonly id: number;
	readonly slug: string;
};

export type ManagedConnectionInput = {
	readonly id?: string;
	readonly adapter: string;
	readonly name: string;
	readonly base_url?: string;
	/** Omitted on edit to retain the stored credential. */
	readonly key?: string;
	readonly config?: ConnectionConfig;
};

/** Safe to display; never includes credentials or raw upstream errors. */
export type ConnectionCheck = {
	readonly ok: boolean;
	readonly message: string;
	readonly details?: readonly string[];
};

/** A workspace's connection for display: never its key. */
export type ConnectionSummary = {
	readonly id: string;
	readonly adapter: string;
	readonly base_url: string | null;
	readonly created_at: string;
	readonly name: string;
	readonly config: ConnectionConfig;
	readonly checked_at: string | null;
	readonly check_error: string | null;
	/** Capabilities it serves, as `name@version`. */
	readonly capabilities: readonly string[];
};
