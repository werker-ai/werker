/**
 * Building a team by hand on /factories/teams and a starter's page.
 * See apps/site/src/content/docs/engineering/ui.md "Starters".
 */

export const teams_copy = {
	new_team: 'New team',
	new_team_title: 'New team',
	new_team_description:
		'It starts with a lead and one specialist, as the default team has them. Add, remove and change members on its page.',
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
	told: 'How this member will be told',
	told_hint:
		'Each turn a member is given the room’s conversation prompt, then its instructions. Werker adds who it is and who it can ask.',
	// A member's role.
	lead: 'Lead',
	member: 'Specialist',
};
