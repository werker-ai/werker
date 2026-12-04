export type Role = 'owner' | 'admin' | 'member' | 'viewer';

/**
 * What permissions are about. `member` is Better Auth's (adding people
 * to a workspace, changing their role, removing them); the rest are
 * Werker's own.
 */
export type Resource =
	| 'member'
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

/**
 * A workspace's change to what one of its roles may do: a permission the
 * role's built-in list lacks, or one taken away from it.
 */
export type PermissionOverride = {
	readonly permission: Permission;
	readonly allowed: boolean;
};

/** A user's role in one workspace. */
export type RunPreferences = {
	readonly new_run_model: string | null;
	/** Null inherits the workspace; 'run' uses the model selected on New. */
	readonly new_planning_model: string | null;
	readonly hide_dictation: boolean;
};

export type Membership = {
	readonly run_preferences?: RunPreferences;
	readonly workspace_id: string;
	readonly workspace_name: string;
	readonly role: Role;
	/** The workspace's changes to this role's permissions, if any. */
	readonly overrides?: readonly PermissionOverride[];
};

/** One role's column in the workspace's permission grid. */
export type RolePermissions = {
	readonly role: Role;
	/** Whether the viewer may change this role's permissions at all. */
	readonly editable: boolean;
	/**
	 * Why nobody, or not this viewer, may change the role: `fixed` for
	 * the top role, `own` for the viewer's own role.
	 */
	readonly locked: 'fixed' | 'own' | null;
	/** Whether any permission differs from the role's built-in ones. */
	readonly changed: boolean;
	readonly permissions: readonly {
		readonly permission: Permission;
		readonly allowed: boolean;
		/** Differs from the role's built-in permissions. */
		readonly changed: boolean;
		/** Whether the viewer may switch this one. */
		readonly editable: boolean;
	}[];
};

/** A member of a workspace, for display. */
export type WorkspaceMember = {
	readonly user_id: string;
	readonly email: string;
	readonly role: Role;
	readonly joined_at: string;
};
