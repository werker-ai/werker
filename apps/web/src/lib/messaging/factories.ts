export const factories_copy = {
	title: 'Factories',
	description_text:
		'Teams of agents you work with in conversations. A lead takes your request and delegates to specialists.',
	empty: 'No factories yet.',
	empty_hint:
		'A factory is a lead and its specialists. Name one, say what it works on, and start a conversation.',
	table_label: 'Factories in this tenant',
	search_noun: 'factories',
	column_name: 'Name',
	column_about: 'Works on',
	column_team: 'Team',
	open: 'Open',
	create_description:
		'Name the team and say what it works on. Werker writes the lead and specialists for that work; adjust them later under Team.',
	brief: 'What this team works on',
	brief_placeholder:
		'What will this team work on? For example: research competitors and write a weekly briefing.',
	team_summary: (specialists: number) =>
		`Lead + ${specialists} ${specialists === 1 ? 'specialist' : 'specialists'}`,
	presets: 'Presets',
	presets_title: 'Factory presets',
	presets_description:
		'What a new lead and a new specialist start with. Changes apply to factories created afterwards; existing teams keep their own settings.',
	presets_hint: 'Members start from your presets.',
	edit_presets: 'Edit presets',
	preset_builtin: 'Built-in',
	preset_edited: 'Edited',
	save_preset: 'Save preset',
	reset_preset: 'Reset to built-in',
	preset_saved: 'Preset saved.',
	preset_reset: 'Preset reset to the built-in.',
	member_name: 'Name',
	instructions: 'Instructions',
	instructions_hint:
		'Standing instructions for this role, sent with every turn.',
	responsibilities_hint:
		'What this member owns in the team. The lead sees it when choosing who to delegate to.',
	lead_tools_hint:
		'A lead coordinates; it usually needs no tools of its own.',
	no_tools: 'No tools',
	sandbox_image_hint:
		'The image this member’s sandbox starts from, picked when the team was set up from its brief.',
	name_required: 'Give the factory a name.',
	model_required: 'Choose a model.',
	new_factory: 'New factory',
	team: 'Team',
	threads: 'Threads',
	no_threads: 'No threads yet.',
	thread_subject: 'Thread subject',
	create_thread: 'Start thread',
	starting_thread: 'Starting…',
	name: 'Factory name',
	description: 'Description',
	lead: 'Lead',
	member: 'Specialist',
	template: 'Agent template',
	model: 'Model',
	responsibilities: 'Responsibilities',
	allowed_tools: 'Allowed tools',
	tools_notice:
		'Tools are available only when configured for this tenant. Unselected tools are blocked.',
	shell: 'Shell',
	classify: 'Classify',
	choose_template: 'Choose an agent template',
	lead_preset: 'Lead preset',
	member_preset: 'Specialist preset',
	edit: 'Edit',
	edit_member: 'Edit configuration',
	save_member: 'Save configuration',
	saving_member: 'Saving…',
	cancel_edit: 'Cancel',
	member_saved: 'Configuration saved.',
	choose_model: 'Choose a model',
	create: 'Create factory',
	creating: 'Creating…',
	required: 'Complete all required fields.',
	clone_notice:
		'Each member gets an independent agent from its preset or a copy of its selected agent.',
	add_member: 'Add specialist',
	remove_member: 'Remove specialist',
	member_number: (number: number) => `Specialist ${number}`,
} as const;

export const factory_starters_copy = {
	title: 'Starters',
	description:
		'Whole teams saved from a factory: its members and room settings, without conversations. Pick one in New factory. Changing a starter applies to factories created afterwards.',
	empty:
		'No starters yet. Open a factory you have shaped, then Team → Save as starter.',
	pick: 'Start from',
	builtin: 'Presets',
	team_hint:
		'Members and room settings come from the starter. A model or tool this tenant no longer has is replaced or left out.',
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
	rename: 'Rename',
	rename_title: 'Rename starter',
	rename_description:
		'The name and description shown when starting a new factory.',
	name: 'Starter name',
	about: 'Description',
	save: 'Save',
	cancel: 'Cancel',
	renamed: 'Starter renamed.',
	remove: 'Delete',
	remove_title: (name: string) => `Delete starter ${name}?`,
	remove_description:
		'Factories created from it keep their teams. This cannot be undone.',
	removed: 'Starter deleted.',
	list_label: 'Starters in this tenant',
} as const;

export const factory_team_copy = {
	working: 'Setting up the team from your brief…',
	working_hint:
		'Werker is writing who the lead and each specialist are for this work. You can leave this page.',
	queued: 'Waiting for a worker…',
	thinking: 'Thinking…',
	done: 'The team for this work',
	done_hint: 'Written from your brief. Adjust any member under Team.',
	failed: 'The team was not set up from your brief',
	failed_hint:
		'It has the members it had before. You can try again, or write each member yourself under Team.',
	retry: 'Try again',
	retrying: 'Starting…',
	hold: 'The team is nearly ready. Write your message now; you can send it as soon as the team is set up.',
	section: 'Set up from the brief',
	brief: 'What this team works on',
	again_hint:
		'Werker rewrites every member’s name, responsibilities and instructions for this work, and may add specialists. Members keep their models, and tools are only ever taken away. History restores the team as it was.',
	again: 'Set up the team again from the brief',
	again_working: 'Setting up the team…',
	again_started:
		'Started. The factory page shows the team when it is ready.',
	brief_required: 'Say what the team works on first.',
} as const;

export const factory_detail_copy = {
	loading_team: 'Checking team status…',
	team_unavailable:
		'Could not check team status. Reload before sending.',
	loading_room: 'Loading room settings…',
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
	team_description:
		'Inspect the team and adjust how its members work.',
	room_settings: 'Rooms',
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
	room_settings_saved: 'Saved.',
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
		'Enter to send · Shift+Enter for a new line · @name or @all to address members',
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
	answer: 'Answer',
	opened_room: 'Opened room',
	opened_from: 'Opened from',
	mention_hint: '@name addresses a member; @all addresses everyone',
	message_required:
		'Address at least one member and enter a message.',
} as const;
