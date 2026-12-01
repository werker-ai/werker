/**
 * The team page where it differs between a saved team and a factory
 * (`components/team-page/`), the creation fit on a factory's page and
 * the New factory dialog. See apps/site/src/content/docs/engineering/factory-rooms.md "Teams".
 */
export const team_page_copy = {
	saved_team: 'Saved team',
	factory_title: 'Team',
	// Changing a factory's team by asking.
	ask_label: 'What should change in this team?',
	stale:
		'The factory changed after this was proposed, so it cannot be applied. Ask again to have it worked out on the team as it is now.',
	no_changes:
		'The proposal leaves the team as it is. Discard it, or ask again in other words.',
	failed_hint: 'The team is unchanged. You can ask again.',
	read_only: 'Your role can read this team but not change it.',
	applied: 'Applied. The factory has the proposed team.',
	edit_member_description:
		'Changes this factory only. Its next turns use the new settings.',
	room_description: 'How conversations in this factory run.',
	// Removing a factory's member.
	remove_member: 'Remove',
	remove_member_title: (name: string) => `Remove ${name}?`,
	remove_member_description:
		'Their messages and turns stay in the conversations under their name. They take no new turns.',
	member_removed: (name: string) => `Removed ${name}.`,
	// Deleting a factory.
	delete_title: (name: string) => `Delete factory ${name}?`,
	delete_description:
		'Its team, rooms and conversations go. Its runs, costs, versions and audit events stay, and its project stays without a factory. This cannot be undone.',
	deleted: (name: string) => `Deleted factory ${name}.`,
	// The team being fitted to a new factory's brief, on the factory page.
	fitting: 'Fitting the team to your brief…',
	fit_failed: 'The team was not fitted to the brief',
	fit_failed_hint:
		'The factory keeps the team it started with. Change it by asking on the Team page.',
	open_team: 'Open Team',
	// The New factory dialog on /factories.
	new_title: 'New factory',
	new_description:
		'Say what the team will work on. Werker asks what it needs to know, writes a brief and makes the team.',
	start_from: 'Start from a saved team',
	no_starter: 'No saved team: written for the work',
} as const;
