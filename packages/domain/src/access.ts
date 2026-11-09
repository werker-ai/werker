export type Role = 'owner' | 'admin' | 'member' | 'viewer';

/** Werker's own resources. Members and invitations are Better Auth's. */
export type Resource =
	| 'agent'
	| 'workflow'
	| 'run'
	| 'connection'
	| 'settings'
	| 'audit'
	| 'billing';

export type Action =
	| 'view'
	| 'create'
	| 'update'
	| 'delete'
	| 'run'
	| 'configure';

/** `action:resource`, for example `update:connection`. */
export type Permission = `${Action}:${Resource}`;

/** A user's role in one tenant. */
export type Membership = {
	readonly tenant_id: string;
	readonly tenant_name: string;
	readonly role: Role;
};

/** A member of a tenant, for display. */
export type TenantMember = {
	readonly user_id: string;
	readonly email: string;
	readonly role: Role;
	readonly joined_at: string;
};
