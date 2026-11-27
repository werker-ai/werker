/** The factory page's brief, status strip, tabs and cards. */
export const factory_page_copy = {
	brief: 'Brief',
	brief_hint: 'what done means and what was assumed',
	works_on: 'What it works on',
	done: 'Done means',
	assumed: 'Assumed',
	team_now: 'Team now',
	waiting_on_you: (count: number) => `${count} waiting on you`,
	cost_today: (cost: string) => `Today ${cost}`,
	cost_partial: 'Some sandbox or service time is not counted yet.',
	loading_status: 'Checking what the team is doing…',
	tabs: 'Factory views',
	work: 'Work',
	metrics: 'Metrics',
	pill: {
		working: 'working',
		waiting: 'waiting on you',
		answered: 'answered',
	},
	last_by_you: 'You',
	questions: 'Waiting on you',
	asked_by: (name: string, subject: string) =>
		`From ${name} · ${subject}`,
	open_room: 'Open the conversation',
	project: 'Project',
	no_project:
		'No project yet: it appears once a member saves files in its sandbox.',
	version: (number: number, time: string) => `v${number} · ${time}`,
	nothing_saved: 'Nothing saved yet',
	more_files: (count: number) => `+ ${count} more`,
	file_count: (count: number) =>
		`${count} ${count === 1 ? 'file' : 'files'}`,
	change: {
		added: 'new',
		modified: 'changed',
		deleted: 'removed',
	},
	changed_in_latest: 'Changed in the latest version',
	browse: 'Browse files',
	browse_short: 'Browse',
	project_unreadable: 'Could not read the project’s files.',
} as const;

/** What a member is doing, as the strip and a room's panel say it. */
export const member_state_copy = {
	working_for: (time: string) => `Working ${time}`,
	reading_for: (time: string) => `Reading ${time}`,
	answering: (name: string, text: string) => `${name}: ${text}`,
	queued: 'Waiting to start',
	waiting_for: (names: string) => `Waiting for ${names}`,
	needs_input: 'Waiting for your answer',
	idle: 'Idle',
} as const;

/** A room: who wrote what to whom, the fold, the live rows, the panel. */
export const room_copy = {
	to_you: '→ you',
	to: (names: string) => `→ ${names}`,
	everyone: 'everyone',
	worked_for: (time: string, count: number) =>
		`Team worked for ${time} · ${count} ${count === 1 ? 'message' : 'messages'} between members`,
	between: 'Messages between members',
	your_message: 'your message',
	queued: 'is waiting to start',
	panel: 'Team, questions and project',
	panel_button: 'Team and project',
	team: 'Team',
	this_room: 'This conversation',
	room_facts: (turns: number, cost: string, started: string) =>
		`${turns} ${turns === 1 ? 'turn' : 'turns'} · ${cost} · started ${started}`,
	stop: '/stop',
	stop_label: 'Stop the team’s work in this room',
	nothing_waiting: 'Nothing waits on you.',
	answer_here: 'Answer',
	new_messages: 'New messages',
} as const;
