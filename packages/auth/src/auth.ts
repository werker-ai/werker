import type { AuthPool } from '@werkerai/db';
import { betterAuth, type BetterAuthOptions } from 'better-auth';
import { organization } from 'better-auth/plugins/organization';
import { access_control, roles } from './access.ts';

export type AuthSettings = {
	/** Pool for the `werker_auth` role, with `search_path=auth`. */
	pool: AuthPool;
	/** Signs cookies and tokens: `WERKER_AUTH_SECRET`. */
	secret: string | undefined;
	/** The app's public origin, e.g. `https://werker.example.com`. */
	base_url: string | undefined;
};

/** Better Auth options for Werker: email and password, organizations. */
export function auth_options(settings: AuthSettings) {
	return {
		appName: 'Werker',
		database: settings.pool,
		secret: settings.secret,
		baseURL: settings.base_url,
		telemetry: { enabled: false },
		advanced: { database: { generateId: 'uuid' } },
		// Users are added by an operator for now, not by signing up.
		emailAndPassword: { enabled: true, disableSignUp: true },
		plugins: [
			organization({
				ac: access_control,
				roles,
				allowUserToCreateOrganization: false,
			}),
		],
	} satisfies BetterAuthOptions;
}

export function create_auth(settings: AuthSettings) {
	return betterAuth(auth_options(settings));
}

export type Auth = ReturnType<typeof create_auth>;
