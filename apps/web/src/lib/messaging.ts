export const product = {
	name: 'Werker',
	tagline: 'Describe the work.',
	description:
		'Werker is being built to turn your instructions into workflows that run.',
	status:
		'This is the project scaffold. Workflow generation and execution are not connected yet.',
} as const;

export const runs_copy = {
	title: 'Runs',
	empty: 'No runs yet. Queue one with the worker’s enqueue script.',
	workflow: 'Workflow',
	agent: 'Agent',
	attempts: 'Attempts',
	model: 'Model',
	events: 'Live events',
	no_events: 'Waiting for the worker…',
	no_events_finished: 'This run recorded no events.',
	result: 'Result',
	error: 'Error',
} as const;

export const sign_in_copy = {
	title: 'Sign in',
	email: 'Email',
	password: 'Password',
	submit: 'Sign in',
	failed: 'That email and password do not match an account.',
} as const;

export const app_copy = {
	nav_workspace: 'Workspace',
	nav_account: 'Account',
	dashboard: 'Dashboard',
	runs: 'Runs',
	settings: 'Settings',
	admin: 'Admin',
	search: 'Search…',
	search_placeholder: 'Type a command or search…',
	no_results: 'No results.',
	navigate: 'Navigate',
	theme: 'Theme',
	light: 'Light',
	dark: 'Dark',
	system: 'System',
	account: 'Account',
	sign_out: 'Sign out',
	toggle_sidebar: 'Toggle sidebar',
} as const;

export const dashboard_copy = {
	title: 'Dashboard',
	description: 'Your latest runs in this tenant (up to 50).',
	total: 'Runs',
	in_progress: 'In progress',
	done: 'Done',
	failed: 'Failed',
	activity: 'Activity',
	activity_description: 'Runs queued per day, last 14 days.',
	recent: 'Recent runs',
	view_all: 'View all',
	kind: 'Kind',
	instructions: 'Instructions',
	status: 'Status',
	queued: 'Queued',
	empty: 'No runs yet. Queue one with the worker’s enqueue script.',
} as const;

export const settings_copy = {
	title: 'Settings',
	description: 'Your account and how Werker looks.',
	profile: 'Profile',
	email: 'Email',
	appearance: 'Appearance',
	appearance_description: 'Saved in this browser.',
	tenants: 'Tenants',
	tenants_description: 'Tenants you belong to and your role in each.',
	tenant: 'Tenant',
	role: 'Role',
	active: 'Active',
} as const;

export const admin_copy = {
	title: 'Admin',
	description: 'Tenant settings and access.',
	tenant: 'Tenant',
	your_role: 'Your role',
	roles: 'Roles and permissions',
	roles_description: 'What each role can do in this tenant.',
	resource: 'Resource',
	members: 'Members',
	members_planned: 'Listing and inviting members is not built yet.',
	connections: 'Connections',
	connections_planned:
		'Listing model provider connections here is not built yet. Add one with the worker’s connect script.',
} as const;
