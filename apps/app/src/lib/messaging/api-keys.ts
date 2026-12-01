/** API keys, in Settings and in Admin → Members. */
export const api_keys_copy = {
	title: 'API keys',
	description:
		'A key lets the Werker CLI, or your own agent, work as you in this workspace. It never does more than your role may.',
	member_title: 'Members’ API keys',
	member_description:
		'A key acts as its owner. Removing a member removes their keys.',
	table_label: 'Your API keys',
	member_table_label: 'Members’ API keys',
	noun: 'API keys',
	empty: 'You have no API keys.',
	member_empty: 'Nobody has an API key.',
	name: 'Name',
	name_example: 'Laptop',
	owner: 'Owner',
	access: 'Access',
	last_used: 'Last used',
	never_used: 'Never',
	expires: 'Expires',
	expired: 'Expired',
	add: 'New key',
	new_title: 'New API key',
	new_description:
		'Name it after where it will be used, so you know which one to revoke.',
	read: 'Read',
	read_write: 'Read and write',
	read_hint: 'Sees runs, agents, workflows, factories and files.',
	write_hint:
		'Also starts, stops and changes work, which can spend money.',
	answers: 'Answers',
	can_answer: 'Let it answer for you',
	can_answer_hint:
		'It can answer what a run stopped to ask and approve a brief. An agent with the key could then approve its own work.',
	lasts: 'Lasts',
	days: (days: number) => (days === 365 ? '1 year' : `${days} days`),
	create: 'Make key',
	creating: 'Making…',
	cancel: 'Cancel',
	made_title: 'Copy your key now',
	made_description:
		'It is shown only this once. Anyone who has it can work as you until it expires or you revoke it.',
	copy: 'Copy the key',
	done: 'Done',
	revoke: 'Revoke',
	revoke_title: (name: string) => `Revoke ${name}?`,
	revoke_description:
		'Whatever uses it stops working at once. This cannot be undone.',
	revoked: (name: string) => `Revoked ${name}.`,
} as const;
