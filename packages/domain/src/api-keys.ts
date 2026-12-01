/** The longest name an API key can have. */
export const api_key_name_length = 60;

/** How many days a key can last, as the form offers them. */
export const api_key_days = [7, 30, 90, 365] as const;

export type ApiKeyDays = (typeof api_key_days)[number];

export const default_api_key_days: ApiKeyDays = 90;

/** What every key starts with, so a leaked one can be recognised. */
export const api_key_prefix = 'wk_';

/** What a key may do, within what its owner's role may. */
export type ApiKeyAccess = {
	/** Start, change and stop work. Without it the key only reads. */
	readonly can_write: boolean;
	/** Answer what a run stopped to ask, and approve a brief. */
	readonly can_answer: boolean;
};

/** A key as it is listed. The key itself is never kept. */
export type ApiKey = ApiKeyAccess & {
	readonly id: string;
	readonly name: string;
	/** Its first characters, to tell keys apart. */
	readonly key_start: string;
	readonly expires_at: string;
	readonly last_used_at: string | null;
	readonly created_at: string;
};

/** A key with whose it is, as an admin sees it. */
export type MemberApiKey = ApiKey & {
	readonly user_id: string;
	readonly email: string;
};

/** How a request reached Werker; a client names itself. */
export const request_clients = ['app', 'api', 'cli', 'mcp'] as const;

export type RequestClient = (typeof request_clients)[number];
