import {
	add_user_to_tenant,
	create_auth,
	current_user,
	is_role,
	list_tenant_members,
	role_can,
	set_active_tenant,
	sign_in_email,
	sign_out,
	type Auth,
	type CookieToSet,
} from '@werkerai/auth';
import { create_auth_pool, local_auth_url } from '@werkerai/db';
import type { Membership, Permission } from '@werkerai/domain';

export {
	add_user_to_tenant,
	current_user,
	is_role,
	set_active_tenant,
	sign_in_email,
	sign_out,
};

export type { Auth, CookieToSet };

/** A tenant's members; the caller checks the viewer may see them. */
export function list_members(auth: Auth, tenant_id: string) {
	return list_tenant_members(auth, tenant_id);
}

/** Sets up Better Auth on its own pool (role `werker_auth`). */
export function connect_auth(settings: {
	url?: string | undefined;
	secret?: string | undefined;
	base_url?: string | undefined;
}) {
	const pool = create_auth_pool(
		settings.url || local_auth_url(process.env.POSTGRES_PORT),
	);

	const auth = create_auth({
		pool,
		secret: settings.secret,
		base_url: settings.base_url,
	});

	return { auth, close: () => pool.end() };
}

/** Better Auth's HTTP endpoints, mounted at `/api/auth`. */
export function handle_auth_request(auth: Auth, request: Request) {
	return auth.handler(request);
}

/**
 * The membership a request acts through: the active tenant, or the
 * user's first. Null when the user belongs to no tenant.
 */
export function choose_membership(
	memberships: readonly Membership[],
	active_tenant_id: string | null,
) {
	return (
		memberships.find((m) => m.tenant_id === active_tenant_id) ??
		memberships[0] ??
		null
	);
}

/** Whether a membership's role holds a permission. */
export function has_permission(
	membership: Membership | null,
	permission: Permission,
) {
	return membership !== null && role_can(membership.role, permission);
}
