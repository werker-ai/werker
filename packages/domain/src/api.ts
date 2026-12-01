import type { Membership } from './access.ts';
import type { ApiKeyAccess } from './api-keys.ts';

/**
 * The HTTP API's version. It goes up when a client made for the one
 * before would no longer work.
 */
export const api_version = 1;

/** The response header the API's version is in. */
export const api_version_header = 'werker-api-version';

/** The request header a client names itself in. */
export const api_client_header = 'werker-client';

/** Who a key acts as, as `GET /api/v1` answers. */
export type ApiIdentity = ApiKeyAccess &
	Pick<Membership, 'workspace_name' | 'role'> & {
		readonly api_version: number;
		readonly email: string;
	};

/** An operation as `GET /api/v1/operations` lists it. */
export type ApiOperation = {
	readonly name: string;
	readonly kind: 'read' | 'write' | 'answer';
	readonly summary: string;
	/** Its input, as JSON Schema. */
	readonly input: object;
};

/** What a request that failed is answered with. */
export type ApiFailure = {
	readonly error: {
		readonly reason: string;
		readonly message: string;
	};
};
