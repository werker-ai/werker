/**
 * Building a team by hand on /factories/presets and a starter's page,
 * and the role presets new members start as. See docs/ui.md
 * "Starters" and "Role presets".
 */

export const teams_copy = {
	new_team: 'New team',
	new_team_title: 'New team',
	new_team_description:
		'It starts with a lead and one specialist, as the presets below have them. Add, remove and change members on its page.',
	name: 'Name',
	name_placeholder: 'Release notes team',
	purpose: 'What it is for',
	purpose_placeholder:
		'Turns merged pull requests into release notes.',
	create: 'Create team',
	creating: 'Creating…',
	cancel: 'Cancel',
	created: (name: string) => `Created ${name}.`,
	// The members of a starter.
	add_member: 'Add member',
	new_member_name: (count: number) => `Specialist ${count}`,
	added: (name: string) => `Added ${name}`,
	removed: (name: string) => `Removed ${name}`,
	made_lead: (name: string) => `Made ${name} the lead`,
	moved: (name: string) => `Moved ${name}`,
	member_actions: (name: string) => `More for ${name}`,
	make_lead: 'Make lead',
	move_up: 'Move up',
	move_down: 'Move down',
	remove: 'Remove',
	team_rules:
		'A team has one lead and at least one specialist; the lead takes your requests and asks the others.',
	// One member's editor.
	model: 'Model',
	no_tools: 'No tools',
	tools: 'Tools',
	tools_hint: 'Only the tools this workspace has.',
	tool_descriptions: new Map([
		[
			'shell',
			'Runs commands and works with files in its own sandbox.',
		],
		['classify', 'Sorts text into categories you name.'],
	]),
	edit: 'Edit',
	discarded: 'Discarded.',
	save: 'Save',
	saving: 'Saving…',
	unchanged: 'Nothing changed yet.',
	reset: 'Reset to built-in',
	told: 'How this member will be told',
	told_hint:
		'Each turn a member is given the room’s conversation prompt, then its instructions. Werker adds who it is and who it can ask.',
	// The role presets.
	presets_title: 'New members start as…',
	presets_hint:
		'What a lead or a specialist starts with when a team is created without a starter, or a member is added to one.',
	lead: 'Lead',
	member: 'Specialist',
	builtin: 'Built-in',
	edited: 'Edited',
	preset_saved: 'Preset saved.',
	preset_reset: 'Preset reset to the built-in.',
	preset_ask: 'Change the presets by asking',
	preset_ask_label: 'What should change in the presets?',
	preset_ask_placeholder: 'Make the specialist write tests first…',
	preset_stale:
		'The presets changed after this was proposed, so it cannot be applied. Ask again to have it worked out on the presets as they are now.',
	preset_no_changes:
		'The proposal leaves the presets as they are. Discard it, or ask again in other words.',
	preset_failed_hint: 'The presets are unchanged. You can ask again.',
	preset_read_only:
		'Your role can read the presets but not change them.',
	preset_applied: 'Applied. New members start as proposed.',
};
