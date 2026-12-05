export const factories_copy = {
	title: 'Factories',
	description_text:
		'Teams of agents you work with in conversations. A lead takes your request and delegates to specialists.',
	empty: 'No factories yet.',
	empty_hint:
		'A factory is a lead and its specialists. Name one, say what it works on, and start a conversation.',
	table_label: 'Factories in this workspace',
	search_noun: 'factories',
	column_name: 'Name',
	column_about: 'Works on',
	column_team: 'Team',
	open: 'Open',
	presets: 'Teams',
	member_name: 'Name',
	instructions: 'Instructions',
	instructions_hint:
		'Standing instructions for this role, sent with every turn.',
	responsibilities_hint:
		'What this member owns in the team. The lead sees it when choosing who to delegate to.',
	new_factory: 'New factory',
	team: 'Team',
	responsibilities: 'Responsibilities',
	required: 'Complete all required fields.',
} as const;

export const factory_starters_copy = {
	section: 'Starter',
	save_hint:
		'Save this team as a starter: its members and room settings, without conversations. New factories can then start from it.',
	linked_hint: (name: string) =>
		`New factories can start from ${name}. Update it to give them this team as it is now; factories that already exist are not changed.`,
	save_as: 'Save as starter',
	save_as_new: 'Save as new starter',
	update: 'Update starter',
	saved: (name: string) => `Saved starter ${name}.`,
	updated: (name: string) => `Updated starter ${name}.`,
	manage: 'Manage starters',
	cancel: 'Cancel',
	renamed: 'Starter renamed.',
	remove: 'Delete',
	remove_title: (name: string) => `Delete starter ${name}?`,
	remove_description:
		'Factories created from it keep their teams. This cannot be undone.',
} as const;

export const factory_team_copy = {
	hold: 'The team is being fitted to your brief. Write your message now; you can send it as soon as the team is ready.',
} as const;

export const factory_detail_copy = {
	// Clicking a factory's or saved team's name or description edits it.
	edit_name: 'Click to rename',
	edit_description: 'Click to change the description',
	no_description: 'Add a description',
	renamed: 'Factory updated.',
	loading_team: 'Checking team status…',
	team_unavailable:
		'Could not check team status. Reload before sending.',
	loading_conversations: 'Loading conversations…',
	conversations: 'Conversations',
	no_conversations: 'No conversations yet',
	conversation_hint:
		'Describe the work to start a conversation with your lead.',
	read_only_hint: 'Conversations with this team will appear here.',
	start: 'Start conversation',
	starting: 'Starting…',
	message: 'What would you like the team to work on?',
	placeholder: 'Describe the work, ask a question, or share an idea…',
	conversation_prompt: 'How this team talks',
	conversation_prompt_hint:
		'Given to every member with each turn, before its own instructions.',
	builtin: 'Built-in',
	edited: 'Edited',
	use_builtin_prompt: 'Use the built-in text',
	turn_limit: 'Turns per message',
	turn_limit_hint: (builtin: number) =>
		`How many turns one of your messages may set off, counting every member asked, every follow-up and every member reading along. Members cannot ask each other past it. Blank uses the built-in ${builtin}.`,
	turn_limit_invalid:
		'Give a conversation prompt, and a whole number above 0 for the turn limit or leave it blank.',
	listen: 'Everyone reads every message',
	listen_hint:
		'Members in a room who are not addressed are still given each message, and may speak up when it concerns them. Each read is a model call.',
	save_room_settings: 'Save',
	archived: 'Archived',
	retry: 'Retry send',
	retry_hint:
		'Your conversation was created. Your message is kept here; retry sends it to the same conversation.',
	open: 'Open conversation',
	open_hint:
		'Your message was sent. Open the conversation to continue.',
} as const;

export const factory_threads_copy = {
	messages: 'Messages',
	you: 'You',
	agent: 'Agent',
	empty: 'No messages yet. Send a task to start the conversation.',
	to: 'To',
	message: 'Message',
	placeholder: 'Describe the work or ask a follow-up…',
	keyboard_hint:
		'Enter to send · Shift+Enter for a new line · @ to address members · / for commands',
	send: 'Send message',
	sending: 'Sending…',
	run: 'View run',
	artifact: 'View artifact',
	archived: 'This thread is archived.',
	archived_label: 'Archived',
	archive: 'Archive thread',
	archiving: 'Archiving…',
	archive_failed: 'Could not archive this thread. Please try again.',
	choose_recipient: 'Choose who to address',
	everyone: 'Everyone',
	clear_recipients: 'Clear',
	recipients_hint:
		'Members you address reply in the room. The others are not asked, but see the messages when they are.',
	in_room: 'In this room',
	turn_state: {
		working: 'is working…',
		reading: 'is reading…',
		needs_input: 'is waiting for your answer',
		failed: 'failed without replying',
		cancelled: 'was stopped',
		empty: 'finished without replying',
	},
	opened_room: 'Opened room',
	opened_from: 'Opened from',
	message_required:
		'Address at least one member and enter a message.',
} as const;

export const factory_workflows_copy = {
	section: 'Workflows',
	hint: 'Workflows this team can use, and when one is required. The requirement belongs to this factory: another factory can use the same workflow on different terms.',
	empty: 'No workflows attached yet.',
	empty_hint:
		'Attach a saved workflow the team may use, or one it must use for a named kind of work.',
	attach: 'Attach workflow',
	attaching: 'Attaching…',
	workflow: 'Workflow',
	search_workflows: 'Search workflows',
	no_workflows: 'No saved workflow matches that search.',
	all_attached: 'Every workflow that matches is already attached.',
	requirement: 'Terms',
	requirement_options: {
		available: 'Available',
		required: 'Required',
	},
	kind_of_work: 'Kind of work',
	kind_of_work_hint:
		'The kind of work this workflow is required for, in your words, such as "every article it delivers".',
	kind_of_work_placeholder: 'Every article it delivers',
	applies_when: 'When it applies',
	applies_when_hint:
		'When the requirement applies, in your words. Optional.',
	applies_when_placeholder: 'Any time, or with a condition',
	available_line: 'Available to the team',
	required_line: (kind: string) => `Required for ${kind}`,
	required_line_generic: 'Required',
	applies_line: (when: string) => `Applies ${when}`,
	detach: 'Remove',
	detached: 'Workflow removed.',
	attached: 'Workflow attached.',
	choose_workflow: 'Choose a saved workflow.',
	kind_required:
		'A required workflow needs the kind of work it is for.',
	failed: 'Could not change the workflows. Please try again.',
} as const;
