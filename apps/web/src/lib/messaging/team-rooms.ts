/**
 * A factory of several teams on its page and in its rooms: the status
 * strip's rows, the conversations' team badges, the composers and the
 * room panel. With one team none of this shows. See apps/site/src/content/docs/engineering/factory-rooms.md.
 */
export const team_rooms_copy = {
	leads_room: 'Whole factory (leads)',
	factory_row: 'Factory',
	teams_count: (teams: number, agents: number) =>
		`${teams} · ${agents}`,
	teams_label: (teams: number, agents: number) =>
		`Team: ${teams} teams, ${agents} agents`,
	working: (count: number) => `${count} working`,
	/** A member's state as a mark's dot says it. */
	state: {
		working: 'working',
		needs_input: 'waiting for you',
		waiting: 'waiting',
		idle: 'idle',
	},
	room: 'Conversation for',
	via: (team: string, lead: string) => `${team} (via ${lead})`,
	message_room: (name: string) =>
		`Message ${name}… (@ for a member or a team, / for commands)`,
	message_leads:
		'Message the leads… (@ for a member or a team, / for commands)',
	team_heading: (name: string) => `${name} team`,
	leads_heading: 'The leads',
	member_count: (count: number) =>
		`${count} ${count === 1 ? 'member' : 'members'}`,
	other_teams: 'Other teams, through their leads',
	members_of: (name: string) => `${name}: members`,
	team_of: (name: string) => `Team: ${name}`,
} as const;
