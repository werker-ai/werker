import {
	ORIGIN,
	POSTGRES_PORT,
	WERKER_AUTH_DATABASE_URL,
	WERKER_AUTH_SECRET,
	WERKER_DATABASE_URL,
} from '$app/env/private';
import { connect_auth, connect_database } from '@werkerai/core';

export const db = connect_database(
	WERKER_DATABASE_URL ??
		`postgres://werker_app:werker_app@127.0.0.1:${POSTGRES_PORT}/werker`,
);

let auth_connection: ReturnType<typeof connect_auth> | undefined;

/**
 * Better Auth, created on first use: it refuses to start in production
 * without WERKER_AUTH_SECRET, and the build imports this module.
 */
export function auth() {
	auth_connection ??= connect_auth({
		url: WERKER_AUTH_DATABASE_URL,
		secret: WERKER_AUTH_SECRET,
		base_url: ORIGIN,
	});

	return auth_connection.auth;
}

// adapter-node emits this on SIGTERM/SIGINT; open connections would
// otherwise keep the process alive.
process.once('sveltekit:shutdown', () => {
	void db.close().catch(() => {});
	void auth_connection?.close().catch(() => {});
});
