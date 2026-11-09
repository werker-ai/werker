import { add_user_to_tenant, type Auth } from './access.ts';

/**
 * The local development user. `pnpm dev:seed` creates it, and the
 * web app signs in as it when running under `vite dev`. Production
 * builds never use it.
 */
export const dev_user = {
	email: 'auto-dev@werker.local',
	password: 'werker-dev-password',
	tenant: 'tenant-a',
} as const;

/** Creates the dev user and its tenant if a reset removed them. */
export function ensure_dev_user(auth: Auth) {
	return add_user_to_tenant(auth, {
		email: dev_user.email,
		password: dev_user.password,
		tenant_slug: dev_user.tenant,
		role: 'owner',
	});
}
