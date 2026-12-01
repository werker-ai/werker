/**
 * The starters on /factories/teams and each starter's own page:
 * what its factories have done, changing it by asking, factories that
 * changed since, and its change log. See apps/site/src/content/docs/engineering/ui.md "Starters".
 */

const plural = (count: number, one: string, many: string) =>
	`${count} ${count === 1 ? one : many}`;

export const starters_copy = {
	title: 'Teams',
	description:
		'Teams you start factories from. Build one here, or save one from a factory that works; each keeps its members and room settings.',
	list_label: 'Starters in this workspace',
	empty_title: 'No starters yet',
	empty:
		'Open a factory whose team works well, then select Team → Save as starter. It appears here, ready to start the next factory from.',
	candidates:
		'Save a factory whose team works well as a starter, and start the next factory from it.',
	no_factories:
		'There are no factories yet. Make one on New, then save its team here as a starter.',
	default: 'Default',
	default_hint:
		'New factories made without a team start with its members, and a member added to a team starts as its lead or first specialist.',
	save_as_starter: 'Save as starter',
	saving: 'Saving…',
	saved: (name: string) => `Saved ${name} as a starter.`,
	handled: (count: number) =>
		count === 0
			? 'No requests finished yet'
			: `${plural(count, 'request', 'requests')} finished`,
	open: (name: string) => `Open starter ${name}`,
	factories: (count: number) =>
		count === 0
			? 'No factory uses it yet'
			: `Used by ${plural(count, 'factory', 'factories')}`,
	drift: (count: number) =>
		count === 1
			? '1 factory has changed since this was saved'
			: `${count} factories have changed since this was saved`,
	outcomes: 'How its factories have done',
	finished: (count: number) =>
		`${plural(count, 'request', 'requests')} finished`,
	succeeded: (percent: number) => `${percent}% succeeded`,
	typical_cost: (cost: string) => `typically ${cost} each`,
	too_little: (count: number) =>
		count === 0
			? 'No requests have finished yet, so there is nothing to go on.'
			: `Too little to go on: only ${plural(count, 'request has', 'requests have')} finished.`,
	incomplete:
		'Some sandbox time or service calls had no price, so the real cost is higher.',
	// The starter page.
	back: 'Teams',
	try_it: 'Try it',
	try_hint: 'Start a new team from this starter on New',
	members: 'Members',
	edit_member: (name: string) => `Edit ${name}`,
	edit_member_title: (name: string) => `Edit ${name}`,
	edit_member_description:
		'Changes this starter only. Factories made from it keep their own members.',
	edit: 'Edit',
	view: 'View',
	member_saved: (name: string) => `Saved ${name}.`,
	room: 'Room settings',
	room_edit_title: 'Room settings',
	room_edit_description:
		'How conversations in a factory made from this starter run.',
	room_saved: 'Room settings saved.',
	prompt_builtin: 'Conversation prompt: the built-in one',
	prompt_edited: 'Conversation prompt: its own',
	turns_builtin: (limit: number) =>
		`Turns per message: the built-in ${limit}`,
	turns: (limit: number) => `Turns per message: ${limit}`,
	listen_on: 'Everyone reads every message',
	listen_off: 'Members read only what is sent to them',
	deleted: (name: string) => `Deleted starter ${name}.`,
	// Changing the starter by asking.
	ask: 'Change it by asking',
	ask_label: 'What should change in this starter?',
	ask_placeholder:
		'Make the reviewer also check accessibility, add a tester…',
	ask_hint:
		'Enter to ask, Shift+Enter for a new line, @ for a member. Nothing changes until you apply what Werker proposes.',
	ask_send: 'Ask',
	asking: 'Asking…',
	mention_menu: 'Members',
	working: 'Working out the change…',
	queued: 'Waiting for a worker…',
	thinking: 'Thinking…',
	asked: (request: string) => `You asked: ${request}`,
	asked_by: (who: string, request: string) =>
		`${who} asked: ${request}`,
	proposed: 'Proposed change',
	no_changes:
		'The proposal leaves the starter as it is. Discard it, or ask again in other words.',
	apply: 'Apply',
	applying: 'Applying…',
	discard: 'Discard',
	applied: 'Applied. The starter has the proposed team.',
	discarded: 'Discarded.',
	stale:
		'The starter changed after this was proposed, so it cannot be applied. Ask again to have it worked out on the starter as it is now.',
	ask_again: 'Ask again',
	failed: 'The change was not worked out',
	failed_hint: 'The starter is unchanged. You can ask again.',
	read_only: 'Your role can read this starter but not change it.',
	// Factories whose team differs from the starter.
	drift_title: 'Factories that changed since',
	drift_empty:
		'Every factory made from this starter still has its team.',
	drift_changes: (count: number) =>
		`${plural(count, 'change', 'changes')} from the starter`,
	show_changes: 'Show changes',
	hide_changes: 'Hide changes',
	copy_in: 'Copy into starter',
	copy_in_hint: (factory: string) =>
		`The starter takes ${factory}’s members and room settings as shown. Factories made from it keep their teams.`,
	copied: (factory: string) => `Copied ${factory} into the starter.`,
	// The change log.
	log: 'Recent changes',
	log_empty: 'No changes recorded yet.',
	log_all: 'Full history',
	log_run: 'See the run',
	log_by: (who: string, when: string) => `${who} · ${when}`,
	// Diffs.
	room_part: 'Room settings',
	// The factory page's Update starter dialog.
	update_title: (name: string) => `Update ${name}?`,
	update_description: (name: string, factory: string) =>
		`${name} takes ${factory}’s team as it is now. Factories made from it keep their teams.`,
	update_nothing: (name: string) =>
		`Nothing to copy: ${name} already has this team.`,
	update_loading: 'Comparing with the starter…',
	update_confirm: 'Update starter',
	cancel: 'Cancel',
	close: 'Close',
	// /new.
	pick_group: 'Starters',
	pick_hint: 'Make a team from this starter',
	pick_chip: (name: string) => `Team from starter ${name}`,
} as const;
