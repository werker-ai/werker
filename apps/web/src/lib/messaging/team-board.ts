/**
 * The team board on a starter's page and a factory's Teams page: the
 * factory lead above one column per team, members moved between teams.
 * See docs/agents-workflows-factories.md "Starters".
 */

const plural = (count: number, one: string, many: string) =>
	`${count} ${count === 1 ? one : many}`;

export const team_board_copy = {
	board: 'Teams board, scrolls sideways',
	factory_lead: 'Factory lead',
	head: 'Head',
	lead: 'Lead',
	save: 'Save',
	drop_here: 'Drop here',
	// A diff of teams: on a starter's proposal, drift and log.
	teams_part: 'Teams',
	renamed: 'renamed',
	new_team: 'New team',
	gone_team: 'Removed team',
	now_for: 'is now for',
	moves: 'moves',
	led_by_factory_lead: 'Led by the factory lead',
	team_label: (name: string) => `${name} team`,
	members_count: (count: number) =>
		plural(count, 'member', 'members'),
	no_purpose: 'No purpose yet',
	rename: (name: string) => `Rename ${name}`,
	edit_purpose: (name: string) => `Change what ${name} is for`,
	team_name: 'Team name',
	team_purpose: 'What the team is for',
	team_actions: (name: string) => `More for ${name}`,
	add_team: 'Add team',
	add_team_hint: 'A lead is created with it',
	add_team_full: (most: number) =>
		`A factory has at most ${most} teams. Remove one to add another.`,
	add_team_confirm: 'Add',
	cancel: 'Cancel',
	new_team_name: 'Team',
	add_member: 'Add member',
	team_full: (team: string, most: number) =>
		`${team} has ${most} members besides its lead, the most a team has. Move one to another team first.`,
	remove_team: 'Remove team',
	remove_team_hint:
		'Removes the team and everyone in it from this starter.',
	remove_team_members:
		'Move its members to other teams first: a factory keeps every member, as each may have conversations.',
	remove_team_lead_joins: (lead: string, team: string) =>
		`${lead} joins ${team} as a member.`,
	move_to: 'Move to team',
	drag: (name: string) => `Move ${name}`,
	drag_hint:
		'Drag a member by its handle to another team. Keyboard: focus a handle, Space to pick up, arrows to move, Space to drop, Escape to cancel.',
	make_lead_team: 'Make team lead',
	make_lead_factory: 'Make lead',
	cannot_remove_lead:
		'A lead cannot be removed: make another member the lead first.',
	cannot_remove_last:
		'The team needs at least one member besides the lead.',
	// Spoken while moving a member with the keyboard.
	picked: (name: string, team: string, at: number) =>
		`Picked up ${name} in ${team}, place ${at}. Arrows to move, Space to drop, Escape to cancel.`,
	over: (team: string, at: number) => `${team}, place ${at}.`,
	over_full: (team: string) => `${team} is full.`,
	dropped: (name: string, team: string) =>
		`${name} moved to ${team}.`,
	cancelled: (name: string) => `${name} stays where it was.`,
	// Reasons a change is saved with, as the log shows them.
	added_team: (name: string) => `Added team ${name}`,
	removed_team: (name: string) => `Removed team ${name}`,
	renamed_team: (before: string, after: string) =>
		`Renamed ${before} to ${after}`,
	purpose_changed: (name: string) => `Changed what ${name} is for`,
	moved_to: (name: string, team: string) =>
		`Moved ${name} to ${team}`,
	made_team_lead: (name: string, team: string) =>
		`Made ${name} the lead of ${team}`,
	// Checked on the board before saving; the server says more.
	problem_teams: (most: number) =>
		`A factory has at most ${most} teams.`,
	problem_name_empty: 'Each team needs a name.',
	problem_name_long: (most: number) =>
		`A team name is at most ${most} characters.`,
	problem_purpose_long: (most: number) =>
		`A team's purpose is at most ${most} characters.`,
	problem_name_taken: (name: string) =>
		`Two teams are called "${name}": give each its own name.`,
	problem_name_reserved: (name: string) =>
		`A team cannot be called "${name}": @${name.toLowerCase()} already means something in a room.`,
	problem_full: (team: string, most: number) =>
		`${team} has more than ${most} members besides its lead.`,
	problem_lead: (team: string) =>
		`${team} needs one lead: make one of its members its lead.`,
	// A factory's Teams page.
	page_title: 'Teams',
	page_summary: (leads: number, members: number, teams: number) =>
		`${plural(leads, 'lead', 'leads')} and ${plural(members, 'member', 'members')} in ${plural(teams, 'team', 'teams')}. Changes apply to new conversations; running ones finish with the old teams.`,
	edit_member_title: (name: string) => `Edit ${name}`,
	edit_member_description:
		'Changes this member in this factory only.',
	open_teams: 'Teams',
	open_teams_hint: 'Arrange the members in teams',
	saved: 'Teams saved.',
} as const;
