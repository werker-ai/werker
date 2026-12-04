import type { AuthPool } from '@werkerai/db';
import { betterAuth, type BetterAuthOptions } from 'better-auth';
import { admin } from 'better-auth/plugins/admin';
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
		// Members and the workspace's name are managed through Werker's own
		// checks (core's access.ts), which apply a workspace's changes to
		// its roles. Better Auth's HTTP endpoints for the same would skip
		// those. A user has one workspace, so there is none to accept or
		// switch to either.
		disabledPaths: [
			'/organization/accept-invitation',
			'/organization/cancel-invitation',
			'/organization/reject-invitation',
			'/organization/get-invitation',
			'/organization/list-invitations',
			'/organization/list-user-invitations',
			'/organization/invite-member',
			'/organization/leave',
			'/organization/remove-member',
			'/organization/set-active',
			'/organization/update',
			'/organization/update-member-role',
		],
		plugins: [
			// Instance admins (user role `admin`): above every workspace, they
			// set what the whole instance shares, such as its sandboxes.
			// Everyone else has role `user`. The first user added becomes
			// one (`add_user_to_workspace`).
			admin({ defaultRole: 'user', adminRoles: ['admin'] }),
			organization({
				ac: access_control,
				roles,
				allowUserToCreateOrganization: false,
				schema: {
					member: {
						additionalFields: {
							new_run_model: {
								type: 'string',
								required: false,
								input: false,
								returned: false,
							},
							new_planning_model: {
								type: 'string',
								required: false,
								input: false,
								returned: false,
							},
							hide_dictation: {
								type: 'boolean',
								required: false,
								input: false,
								returned: false,
							},
						},
					},
				},
			}),
		],
	} satisfies BetterAuthOptions;
}

export function create_auth(settings: AuthSettings) {
	return betterAuth(auth_options(settings));
}

export type Auth = ReturnType<typeof create_auth>;
