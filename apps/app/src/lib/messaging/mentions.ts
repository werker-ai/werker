import { schedule_copy } from './schedule.ts';

/**
 * The `@` and `/` menus of the composers: `/new`, and a factory's
 * conversations.
 */

const made = {
	agent: 'an agent',
	workflow: 'a workflow',
	factory: 'a team',
} as const;

/** The menus on `/new` and the chips under its text box. */
export const picks_copy = {
	mention_menu: 'Things to use',
	command_menu: 'Commands',
	hint: '@ to use a connection, saved work or a project · / for commands',
	groups: {
		connections: 'Connections',
		saved: 'Agents and workflows',
		projects: 'Projects',
		commands: 'Commands',
	},
	hints: {
		connection: 'Use it',
		search: 'Preferred for search',
		agent: 'Reuse this agent',
		workflow: 'Reuse this workflow',
		project: 'Work in this project',
	},
	commands: {
		agent: 'Make an agent',
		workflow: 'Make a workflow',
		factory: 'Make a team',
		now: 'Start now, without questions',
		schedule: 'Repeat it on a schedule…',
	},
	picked: 'What you picked',
	chips: {
		connection: (name: string) => `Use ${name}`,
		search: (name: string) => `Prefer ${name} for search`,
		agent: (name: string) => `Reuse agent ${name}`,
		workflow: (name: string) => `Reuse workflow ${name}`,
		project: (name: string) => `Work in ${name}`,
		kind: (kind: keyof typeof made) => `Make ${made[kind]}`,
		now: 'Start now, no questions',
		schedule: (
			schedule: Parameters<typeof schedule_copy.repeats>[0],
		) => {
			const words = schedule_copy.repeats(schedule);

			return `${words[0]?.toUpperCase()}${words.slice(1)}`;
		},
	},
	remove: (label: string) => `Remove: ${label}`,
	schedule_title: 'When it repeats',
	schedule_set: 'Set schedule',
	schedule_cancel: 'Cancel',
	not_allowed: {
		connections: 'Your role cannot use connections here.',
		agents: 'Your role cannot run saved agents.',
		workflows: 'Your role cannot run saved workflows.',
		projects: 'Your role cannot open projects.',
		starters: 'Your role cannot make a team from a starter.',
	},
} as const;

/** The menus of a factory conversation's composer. */
export const room_menu_copy = {
	mention_menu: 'Members to address',
	command_menu: 'Commands',
	members: 'Members',
	lead: 'The lead',
	lead_hint: 'Whoever leads the team',
	all: 'Everyone',
	all_hint: 'Every member',
	teams: 'Teams',
	room: 'This room',
	factory: 'The factory lead',
	via: (handle: string, lead: string) =>
		lead ? `@${handle} · via ${lead}` : `@${handle}`,
	commands: 'Commands',
	status: 'Ask the lead for a status report',
	stop: 'Stop the team’s work in this room',
	status_request:
		'Status report, please: what is done, what is in progress and who has it, what is blocked, and what you need from me. Keep it short.',
	no_lead: 'This team has no lead to ask.',
	stopping: 'Stopping…',
	stopped: (here: number, elsewhere: number) => {
		const turns = (count: number) =>
			`${count} ${count === 1 ? 'turn' : 'turns'}`;

		if (!here && !elsewhere)
			return 'Nothing to stop: no turn in this room is queued, running or waiting.';

		const opened = elsewhere
			? `, and ${turns(elsewhere)} in rooms opened from it`
			: '';

		return `Stopped ${turns(here)} in this room${opened}. No follow-up turn will start.`;
	},
} as const;
