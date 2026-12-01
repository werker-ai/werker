export const equipment_copy = {
	title: 'Equipment',
	description:
		'The procedure this agent worked out on a run. Its later runs are given it, so they do not work the job out again.',
	empty:
		'None yet. When a run of this agent works out a repeatable procedure, it is saved here.',
	from_run: 'Worked out on',
	source_run: 'this run',
	discard: 'Discard',
	discarding: 'Discarding…',
	discard_note:
		'Discarding makes the next run work the job out again. Editing the role or task also sets it aside.',
} as const;

export const audit_copy = {
	tab: 'Audit',
	description:
		'What people, Werker and agents did in this workspace, newest first. Nothing here can be changed or deleted.',
	groups: {
		connection: 'Connection',
		member: 'Member',
		role: 'Role',
		instance: 'Instance',
		run: 'Run',
		sandbox: 'Sandbox',
		shell: 'Shell command',
		service: 'Service call',
		mcp: 'MCP call',
		agent: 'Agent',
		workflow: 'Workflow',
		schedule: 'Schedule',
		factory: 'Factory',
		models: 'Allowed models',
		score: 'Score',
		session: 'Sign-in',
	},
	when: 'When',
	who: 'Who',
	kind: 'Kind',
	what: 'What happened',
	run: 'Run',
	details: 'Details',
	sources: { user: 'A person', system: 'Werker', agent: 'An agent' },
	empty: 'Nothing recorded yet.',
	empty_filtered: 'Nothing recorded for this.',
	instance_title: 'Instance',
	instance_description:
		'Changes to what the whole instance shares. Only instance admins see these.',
	only: (label: string) => `Only events touching ${label}`,
	about: (label: string) => `Only events touching ${label}`,
	clear: 'Show everything',
	copy_details: 'Copy details',
	search_noun: 'events',
	table_label: 'Audit events in this workspace',
	instance_table_label: 'Audit events of the instance',
	run_title: 'Audit log',
	run_description:
		'Who started and stopped this run, its sandbox, the shell commands it ran and the services it called.',
	run_show: 'Show audit log',
	run_hide: 'Hide audit log',
	run_refresh: 'Refresh',
	run_table_label: 'Audit events of this run',
	run_empty: 'Nothing recorded for this run yet.',
} as const;
