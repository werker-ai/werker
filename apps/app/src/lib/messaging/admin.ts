export const admin_copy = {
	title: 'Admin',
	description: 'Access and connections.',
	workspace_name: 'Workspace name',
	rename_workspace: 'Rename workspace',
	workspace_renamed: (name: string) =>
		`The workspace is now ${name}.`,
	your_role: 'Your role',
	members: 'Members',
	members_noun: 'members',
	members_label: 'Members of this workspace',
	connections: 'Connections',
	connections_noun: 'connections',
	connections_label: 'Workspace connections',
	connections_description:
		'Model providers and services this workspace’s runs can use. Credentials are never shown.',
	tools: 'Tools',
	tools_description: 'Every run in this workspace can use these.',
	roles: 'Roles',
	roles_description:
		'What each role can do in this workspace. Switch a permission on or off for a role; a dashed outline marks a change.',
	roles_built_in: 'Built-in',
	roles_edited: 'Edited',
	roles_reset: 'Reset to built-in',
	roles_reset_label: (role: string) => `Reset ${role} to built-in`,
	roles_reset_done: (role: string) =>
		`${role} is back to its built-in permissions.`,
	roles_locked_fixed: 'Locked: keeps every permission',
	roles_locked_own: 'Locked: your own role',
	roles_not_held:
		'You do not hold this permission, so you cannot switch it.',
	fixed_rules: 'Fixed rules',
	fixed_rules_description:
		'Not settings. Shown so nobody goes looking for a switch.',
	fixed_rules_list: [
		'Owner keeps every permission.',
		'Nobody changes their own role’s permissions.',
		'You can switch only permissions you hold yourself.',
		'Nobody changes or removes themselves, or a member whose role is above their own.',
	],
	planned: 'Planned',
	planned_description: 'Not built yet. Nothing here works.',
	planned_list: [
		{
			name: 'Invite by email',
			detail:
				'Werker emails a sign-in link, so an admin no longer types a password.',
		},
		{
			name: 'Change your own password',
			detail: 'A member replaces the password an admin gave them.',
		},
		{
			name: 'Change log',
			detail:
				'Who added, re-roled or removed a member, and who changed a role.',
		},
	],
	member_locked_self: 'Locked: this is you',
	member_locked_above: 'Locked: above your role',
	stat_members: (roles: readonly string[]) => {
		const counts = new Map<string, number>();

		for (const role of roles)
			counts.set(role, (counts.get(role) ?? 0) + 1);

		return [...counts]
			.map(([role, count]) => `${count} ${role}`)
			.join(', ');
	},
	stat_models: (available: number) =>
		`allowed, of ${available} available`,
	stat_none: 'None yet',
	permission_label: (
		action: string,
		resource: string,
		role: string,
	) => `${role}: ${action} ${resource}`,
	add_member: 'Add member',
	add_member_description:
		'They can sign in with this email and password straight away. Werker sends no email, so pass the password on yourself.',
	password: 'Password',
	password_hint:
		'At least 8 characters. Ignored for someone who was removed from a workspace: they keep their own password.',
	adding: 'Adding…',
	add: 'Add',
	member_added: (email: string) => `Added ${email}.`,
	member_added_existing: (email: string) =>
		`Added ${email}. They already had an account, so their password is unchanged.`,
	change_role: 'Change role',
	role_changed: (email: string, role: string) =>
		`${email} is now ${role}.`,
	remove_member: 'Remove from workspace',
	remove_member_title: (email: string) => `Remove ${email}?`,
	remove_member_description:
		'They lose access to this workspace. Their account and what they made here stay.',
	remove: 'Remove',
	member_removed: (email: string) => `Removed ${email}.`,
	resource: 'Resource',
	you: 'You',
	email: 'Email',
	role: 'Role',
	joined: 'Joined',
	provider: 'Provider',
	base_url: 'Base URL',
	added: 'Added',
	copy_email: 'Copy email',
	copy_id: 'Copy connection ID',
	no_tools: 'No tools bound yet.',
	models: 'Models',
	classifier_model: 'Decision model',
	classifier_model_description:
		'Answers the yes/no questions Werker asks before it spends a model turn: whether to read along, which saved work fits, what a step decided. Without one, those steps are skipped.',
	classifier_model_none: 'None connected',
	classifier_label: (name: string, dollars: number) =>
		dollars ? `${name} · $${dollars}/1M` : name,
	planning_model: 'Planning model',
	planning_model_description:
		'Decides what each description on New needs and writes it. The model picked on New then only does the work.',
	planning_model_none: 'Same as the model picked on New',
	dictation_model: 'Dictation',
	dictation_model_description:
		'Lets people speak what they describe on New. The browser sends the microphone’s audio straight to this model’s provider, which bills by the minute.',
	dictation_model_none: 'Off',
	dictation_model_unavailable:
		'None of this workspace’s connections offers live dictation. Add an OpenAI connection.',
	models_noun: 'models',
	models_label: 'Chat models this workspace’s connections offer',
	models_description:
		'Chat models from this workspace’s connections. Werker asks each provider which models its key can use; runs can only pick models that are available and allowed.',
	model: 'Model',
	availability: 'Availability',
	allowed: 'Allowed',
	allow_model: (model: string) => `Allow ${model}`,
	available: 'Available',
	unavailable: 'Not available',
	unchecked: 'Not checked',
	all_allowed: 'Every available model is allowed.',
	some_allowed: (count: number) =>
		`Only the ${count} allowed ${count === 1 ? 'model' : 'models'} can be used.`,
	check_never: (provider: string) => `${provider}: not checked yet`,
	check_ok: (provider: string, when: string) =>
		`${provider}: checked ${when}`,
	check_failed: (provider: string, reason: string) =>
		`${provider}: check failed: ${reason}`,
	check_now: 'Check now',
	checking: 'Checking…',
	all_on: 'All on',
	all_off: 'All off',
	none_allowed: 'Switch on at least one model to save.',
	save: 'Save',
	saving: 'Saving…',
	cancel: 'Cancel',
	no_models: 'No chat models. Add a model connection first.',
} as const;

export const retention_copy = {
	tab: 'Data retention',
	title: 'Data retention',
	description:
		'How long this instance keeps what grows with use, for every workspace. A worker deletes what is older once a day. Leave a field empty to keep it for ever. Spend, totals, step results, factory conversations and versions are always kept.',
	fields: {
		keep_run_detail_days: {
			label: 'Run detail',
			description:
				'The activity and trace of a run, counted from when the run ended. A run still going keeps its detail.',
		},
		keep_audit_days: {
			label: 'Audit log',
			description: 'Audit events, counted from when they happened.',
		},
		keep_ended_items_days: {
			label: 'Ended items',
			description:
				'Project previews, counted from when they ended, and discarded changes to starters and factories, counted from when they were discarded.',
		},
	},
	days: 'days',
	placeholder: 'Keep for ever',
	default_note: (days: number) => `Default: ${days} days.`,
	save: 'Save',
	saving: 'Saving…',
	saved: 'Retention settings saved.',
} as const;
