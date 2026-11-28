export const history_copy = {
	open: 'History',
	title: 'History',
	descriptions: {
		agent:
			'Each saved change to this agent, newest first. Restoring a version saves it as a new one.',
		workflow:
			'Each saved change to this workflow and its steps, newest first. Restoring a version saves it as a new one.',
		factory:
			'Each saved change to this factory, its room settings and its members, newest first. Restoring a version saves it as a new one.',
		factory_preset:
			'Each saved change to this preset, newest first. Restoring a version saves it as a new one.',
		factory_starter:
			'Each saved change to this starter, its room settings and its members, newest first. Restoring a version saves it as a new one.',
	},
	list_label: 'Versions',
	empty:
		'No versions yet. One is saved each time this is changed from now on.',
	loading: 'Loading the history…',
	failed: 'The history could not be loaded.',
	version: (version: number) => `Version ${version}`,
	current: 'Current',
	// Who made a change nobody is named for.
	sources: { user: 'Someone', system: 'Werker', agent: 'An agent' },
	first: 'First version: nothing earlier to compare with.',
	changes: (count: number) =>
		count === 1 ? '1 change' : `${count} changes`,
	restore: 'Restore',
	restore_label: (version: number) => `Restore version ${version}`,
	restore_title: (version: number) => `Restore version ${version}?`,
	restore_description:
		'This sets it back to how it was in that version, as a new version. Nothing in the history is removed, so this can be undone the same way.',
	restore_action: 'Restore',
	cancel: 'Cancel',
	restored: (version: number) => `Restored version ${version}.`,
	before: 'Before',
	after: 'After',
	added: 'Added',
	removed: 'Removed',
	fields: {
		name: 'Name',
		instructions: 'Role',
		task: 'Task',
		description: 'Description',
		role: 'Position in the team',
		responsibilities: 'Responsibilities',
		model_id: 'Model',
		allowed_tools: 'Tools',
		sandbox_image: 'Sandbox image',
		conversation_prompt: 'How this team talks',
		turn_limit: 'Turns per message',
		listen: 'Everyone reads every message',
		customised: 'Edited by this tenant',
		agent: 'Agent',
		position: 'Place in the order',
		step: 'Step',
		member: 'Member',
	},
	// A workflow step's instructions are its task.
	step_fields: { instructions: 'Task' },
	member_fields: { instructions: 'Instructions' },
	values: { none: 'None', yes: 'Yes', no: 'No' },
} as const;
