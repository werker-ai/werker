/**
 * Every part the platform has: the records that can be created, what
 * starts work, what an agent can be given, and the tools, capabilities
 * and connection adapters behind them. Anything that describes the
 * platform to a model or a person reads this, and tests fail when a
 * table, column, tool, capability or adapter is not listed here.
 * See apps/site/src/content/docs/engineering/creation-schema.md.
 */

/**
 * `offered`: built, and the generator can use it. `built`: built, not
 * offered to the generator; `reason` says why. `planned`: not built.
 */
export type RegistryStatus = 'offered' | 'built' | 'planned';

/** Who creates a thing today. */
export type Creator =
	| 'user'
	| 'generator'
	| 'agent'
	| 'scheduler'
	| 'operator'
	| 'system';

/** A table's columns, or `external` when another library owns them. */
export type TableColumns = readonly string[] | 'external';

type Entry = {
	readonly status: RegistryStatus;
	/** Why it is not offered; required unless `offered`. */
	readonly reason?: string;
	readonly summary: string;
};

type ThingEntry = Entry & {
	readonly created_by: readonly Creator[];
	readonly tables: Readonly<Record<string, TableColumns>>;
};

/** Every kind of record that can be created, with the tables it owns. */
export const things = {
	agent: {
		status: 'offered',
		summary: 'One agent doing one job: a name, a role and a task.',
		created_by: ['user', 'generator', 'system'],
		tables: {
			agents: [
				'archived_at',
				'id',
				'workspace_id',
				'name',
				'instructions',
				'task',
				'source_run_id',
				'created_at',
				'updated_at',
				'plan',
			],
		},
	},
	workflow: {
		status: 'offered',
		summary: 'Ordered steps, each a task done by one agent.',
		created_by: ['user', 'generator'],
		tables: {
			workflows: [
				'archived_at',
				'id',
				'workspace_id',
				'name',
				'description',
				'source_run_id',
				'created_at',
				'updated_at',
				'plan',
			],
			workflow_steps: [
				'workflow_id',
				'position',
				'workspace_id',
				'name',
				'agent_id',
				'instructions',
				'for_each',
				'decide',
			],
		},
	},
	schedule: {
		status: 'offered',
		summary:
			'Runs a saved agent or workflow every hour, day or week at a time in a time zone.',
		created_by: ['user', 'generator'],
		tables: {
			schedules: [
				'id',
				'workspace_id',
				'workflow_id',
				'agent_id',
				'model_id',
				'every',
				'minute',
				'hour',
				'weekday',
				'time_zone',
				'enabled',
				'next_run_at',
				'last_run_at',
				'last_run_id',
				'last_error',
				'created_at',
				'updated_at',
			],
		},
	},
	equipment: {
		status: 'built',
		reason:
			'An agent works it out on a run; it is not planned ahead.',
		summary:
			'The procedure an agent worked out, given to its later runs.',
		created_by: ['agent', 'system'],
		tables: {
			agent_equipment: [
				'id',
				'agent_id',
				'workspace_id',
				'procedure',
				'source_run_id',
				'status',
				'stale_reason',
				'created_at',
			],
		},
	},
	run: {
		status: 'built',
		reason: 'A run is the work being done, not a part of a plan.',
		summary: 'One execution, with its step results and kept files.',
		created_by: ['user', 'scheduler', 'operator', 'system'],
		tables: {
			runs: [
				'planning_model_id',
				'id',
				'workspace_id',
				'connection_id',
				'model_id',
				'instructions',
				'workflow',
				'generate',
				'status',
				'result',
				'error',
				'attempts',
				'lease_until',
				'queued_at',
				'started_at',
				'finished_at',
				'workflow_id',
				'agent_id',
				'pause',
				'resumes',
				'time_zone',
				'plan',
				'archived_at',
				'outcome',
				'shape',
				'project_id',
				'picks',
				'totals_final',
			],
			run_steps: [
				'run_id',
				'resume',
				'position',
				'workspace_id',
				'name',
				'status',
				'summary',
				'reason',
				'account',
				'reported_at',
			],
			run_attachments: [
				'id',
				'run_id',
				'workspace_id',
				'position',
				'name',
				'media_type',
				'size',
				'content',
				'created_at',
			],
			step_files: [
				'id',
				'run_id',
				'workspace_id',
				'resume',
				'position',
				'path',
				'name',
				'media_type',
				'size',
				'project_id',
				'commit_id',
				'created_at',
			],
			factory_turns: [
				'run_id',
				'workspace_id',
				'factory_id',
				'thread_id',
				'agent_id',
				'message_id',
				'parent_run_id',
				'continues_run_id',
				'wave_id',
				'listening',
			],
			run_batches: [
				'id',
				'workspace_id',
				'parent_run_id',
				'position',
				'concurrency',
				'created_at',
			],
			item_runs: [
				'run_id',
				'workspace_id',
				'batch_id',
				'workflow_id',
				'item_key',
				'label',
			],
		},
	},
	factory: {
		status: 'built',
		reason:
			'Made from /new by define_factory beside a plan, not as a step of one.',
		summary: 'A saved team: a lead and members that work in rooms.',
		created_by: ['user', 'generator'],
		tables: {
			factories: [
				'archived_at',
				'id',
				'workspace_id',
				'name',
				'description',
				'conversation_prompt',
				'turn_limit',
				'listen',
				'created_at',
				'starter_id',
				'brief',
				'updated_at',
			],
		},
	},
	factory_member: {
		status: 'built',
		reason:
			'Written with its factory: from a starter, or by the run that fits the team to its brief.',
		summary:
			'An agent in a factory, with a role, a model and allowed tools.',
		created_by: ['user', 'agent'],
		tables: {
			factory_members: [
				'id',
				'workspace_id',
				'factory_id',
				'agent_id',
				'role',
				'responsibilities',
				'model_id',
				'allowed_tools',
				'sandbox_image',
				'team_id',
				'removed_at',
			],
		},
	},
	factory_team: {
		status: 'built',
		reason:
			'Written with its factory, or changed by asking; plans do not make one.',
		summary:
			'A team inside a factory: a name, one line of purpose, a lead and its members.',
		created_by: ['user', 'agent'],
		tables: {
			factory_teams: [
				'id',
				'workspace_id',
				'factory_id',
				'name',
				'purpose',
				'position',
				'created_at',
			],
		},
	},
	factory_workflow: {
		status: 'built',
		reason:
			'Attached by a person from a factory, from the workflows the workspace already saved.',
		summary:
			'A workflow a factory can use, marked available or required for a named kind of work.',
		created_by: ['user'],
		tables: {
			factory_workflows: [
				'id',
				'workspace_id',
				'factory_id',
				'workflow_id',
				'requirement',
				'kind_of_work',
				'applies_when',
				'created_at',
			],
		},
	},
	project: {
		status: 'built',
		reason:
			'Every run with a sandbox works in its project; the generator has nothing to choose (apps/site/src/content/docs/engineering/projects.md).',
		summary:
			'The folder of files a workflow, agent or factory keeps between runs, with a version for each save.',
		created_by: ['system'],
		tables: {
			projects: [
				'id',
				'workspace_id',
				'name',
				'workflow_id',
				'agent_id',
				'factory_id',
				'run_id',
				'head',
				'file_count',
				'size',
				'created_at',
				'updated_at',
			],
			project_saves: [
				'id',
				'workspace_id',
				'project_id',
				'run_id',
				'commit_id',
				'summary',
				'file_count',
				'size',
				'created_at',
			],
			project_previews: [
				'id',
				'workspace_id',
				'project_id',
				'commit_id',
				'status',
				'plan',
				'url',
				'error',
				'output',
				'sandbox',
				'stop_requested_at',
				'reported_at',
				'created_at',
				'expires_at',
				'ended_at',
			],
			project_removals: ['project_id', 'workspace_id', 'created_at'],
		},
	},
	factory_starter: {
		status: 'built',
		reason:
			'A person saves a team as a starter; plans do not make one.',
		summary:
			'A saved team (members and room settings) new factories start from.',
		created_by: ['user'],
		tables: {
			factory_starters: [
				'id',
				'workspace_id',
				'name',
				'description',
				'members',
				'conversation_prompt',
				'turn_limit',
				'listen',
				'created_at',
				'updated_at',
				'teams',
				'is_default',
			],
		},
	},
	room: {
		status: 'built',
		reason:
			'Opened in a factory by a person or a member, not by a plan.',
		summary: 'A conversation in a factory, with its participants.',
		created_by: ['user', 'agent'],
		tables: {
			factory_threads: [
				'id',
				'workspace_id',
				'factory_id',
				'subject',
				'status',
				'created_at',
				'team_id',
			],
			factory_thread_participants: [
				'workspace_id',
				'factory_id',
				'thread_id',
				'agent_id',
			],
		},
	},
	factory_message: {
		status: 'built',
		reason:
			'Written in a room by a person or a member, not by a plan.',
		summary:
			'A message in a room, and a member’s ask of other members.',
		created_by: ['user', 'agent', 'system'],
		tables: {
			factory_messages: [
				'id',
				'workspace_id',
				'factory_id',
				'thread_id',
				'author',
				'author_agent_id',
				'recipients',
				'content',
				'run_id',
				'idempotency_key',
				'created_at',
			],
			factory_asks: [
				'run_id',
				'workspace_id',
				'attempt',
				'pause_committed',
				'content',
				'room_subject',
				'targets',
				'listeners',
				'message_id',
				'followup_run_id',
				'stopped_at',
				'room_team_id',
			],
		},
	},
	connection: {
		status: 'built',
		reason: 'It holds credentials; a person connects a service.',
		summary: 'Where an external service is reached, and its key.',
		created_by: ['user', 'operator'],
		tables: {
			connections: [
				'id',
				'workspace_id',
				'adapter',
				'name',
				'base_url',
				'config',
				'checked_at',
				'check_error',
				'deleted_at',
				'revision',
				'secret_id',
				'created_at',
				'models_checked_at',
				'models_check_error',
			],
			secrets: ['id', 'workspace_id', 'sealed', 'created_at'],
		},
	},
	capability_binding: {
		status: 'built',
		reason: 'An operator setting.',
		summary: 'Which connection and model serve a capability.',
		created_by: ['operator', 'system'],
		tables: {
			capability_bindings: [
				'workspace_id',
				'name',
				'version',
				'connection_id',
				'model_id',
				'created_at',
			],
		},
	},
	model_allow_list: {
		status: 'built',
		reason: 'An admin setting.',
		summary: 'The models a workspace may use; none listed means all.',
		created_by: ['user'],
		tables: {
			workspace_models: ['workspace_id', 'model_id', 'created_at'],
			workspace_settings: [
				'workspace_id',
				'planning_model_id',
				'dictation_model_id',
			],
		},
	},
	workspace: {
		status: 'built',
		reason: 'Access, not work.',
		summary: 'A workspace and the people in it.',
		created_by: ['user', 'operator'],
		tables: {
			'auth.organization': 'external',
			'auth.member': 'external',
			'auth.user': 'external',
		},
	},
	role_override: {
		status: 'built',
		reason: 'Access, not work.',
		summary: 'A workspace’s change to what a role may do.',
		created_by: ['user'],
		tables: {
			role_permission_overrides: [
				'workspace_id',
				'role',
				'permission',
				'allowed',
				'updated_at',
			],
		},
	},
	instance_settings: {
		status: 'built',
		reason: 'An operator setting.',
		summary:
			'Worker concurrency, the email connection and the sandbox: host, network, limits, the images a sandbox can start from with what a probe found installed in each, and how many days to keep run detail, audit events and ended items.',
		created_by: ['operator'],
		tables: {
			instance_settings: [
				'id',
				'email_host',
				'email_port',
				'email_security',
				'email_username',
				'email_password',
				'email_from_name',
				'email_from_address',
				'worker_concurrency',
				'default_workspace_run_limit',
				'sandbox_image',
				'sandbox_memory_mb',
				'sandbox_cpus',
				'sandbox_pids_limit',
				'sandbox_network',
				'sandbox_allowed_hosts',
				'sandbox_host',
				'sandbox_adapter',
				'sandbox_key',
				'sandbox_max_running',
				'sandbox_stop_waiting',
				'attachment_count',
				'attachment_file_mb',
				'sandbox_host_checked',
				'sandbox_host_cpus',
				'sandbox_host_memory_mb',
				'sandbox_host_checked_at',
				'sandbox_host_error',
				'keep_run_detail_days',
				'keep_audit_days',
				'keep_ended_items_days',
			],
			sandbox_provider_keys: ['adapter', 'sandbox_key'],
			sandbox_images: [
				'image',
				'added_at',
				'contents',
				'probed_on',
				'probed_at',
				'probe_error',
				'probe_requested_at',
				'probe_started_at',
			],
		},
	},
	workspace_limit: {
		status: 'built',
		reason: 'An operator setting.',
		summary: 'How many runs a workspace may have running at once.',
		created_by: ['operator'],
		tables: {
			workspace_limits: ['workspace_id', 'max_running_runs'],
		},
	},
	instance_prices: {
		status: 'built',
		reason: 'An operator setting.',
		summary:
			'What sandbox time and service calls cost, for the cost of a run.',
		created_by: ['operator'],
		tables: {
			instance_prices: [
				'kind',
				'key',
				'cpu_second',
				'gib_second',
				'per_call',
				'updated_at',
			],
		},
	},
	score: {
		status: 'built',
		reason: 'A workspace setting made on Observability → Scores.',
		summary:
			'A question a judge answers about a sample of finished runs, pass or fail.',
		created_by: ['user', 'system'],
		tables: {
			'observability.score_definitions': [
				'id',
				'workspace_id',
				'name',
				'question',
				'scope_kind',
				'scope_id',
				'sample_percent',
				'enabled',
				'builtin',
				'include_trace',
				'created_at',
				'updated_at',
			],
		},
	},
} as const satisfies Record<string, ThingEntry>;

export type ThingId = keyof typeof things;

/** Tables that record what happened; nothing creates them as a part. */
export const record_tables = {
	api_keys: {
		reason:
			'A person’s keys for the CLI and MCP, kept as a hash. Nothing makes or reads one yet.',
		columns: [
			'id',
			'workspace_id',
			'member_id',
			'name',
			'key_hash',
			'key_start',
			'can_write',
			'can_answer',
			'expires_at',
			'last_used_at',
			'created_at',
		],
	},
	starter_changes: {
		reason:
			'Each change to a starter or a factory’s team, asked for in words: the run that proposed it, the proposal and whether it was applied or discarded. A new factory’s team is fitted to its brief by one applied automatically.',
		columns: [
			'id',
			'workspace_id',
			'starter_id',
			'run_id',
			'request',
			'proposal',
			'base_updated_at',
			'offered_models',
			'offered_tools',
			'error',
			'requested_by_user_id',
			'requested_by_label',
			'applied_at',
			'discarded_at',
			'created_at',
			'target',
			'factory_id',
			'auto_apply',
		],
	},
	audit_events: {
		reason:
			'What people, the system and agents did, written as it happens.',
		columns: [
			'id',
			'workspace_id',
			'at',
			'action',
			'source',
			'actor_user_id',
			'actor_label',
			'level',
			'message',
			'data',
		],
	},
	emails: {
		reason:
			'Emails to send and how each went: queued by the web app, sent by a worker.',
		columns: [
			'id',
			'to_address',
			'subject',
			'body',
			'status',
			'attempts',
			'max_attempts',
			'send_after',
			'lease_until',
			'error',
			'created_at',
			'finished_at',
		],
	},
	'analytics.page_views': {
		reason:
			'Visitor analytics: one row per page view, written by the web app; no IP address or cookie.',
		columns: [
			'id',
			'at',
			'path',
			'referrer_host',
			'signed_in',
			'workspace_id',
			'device',
			'browser',
			'country',
			'visitor_day',
		],
	},
	'analytics.page_view_salt': {
		reason:
			"Today's random salt for visitor hashes, replaced each UTC day.",
		columns: ['id', 'day', 'salt'],
	},
	audit_event_entities: {
		reason: 'The things each audit event touched.',
		columns: [
			'event_id',
			'workspace_id',
			'entity_type',
			'entity_id',
			'label',
			'entity_role',
		],
	},
	definition_versions: {
		reason:
			'A snapshot of an agent, workflow, factory or starter each time it changes, written with the change, and the run that made it when there was one.',
		columns: [
			'id',
			'workspace_id',
			'entity_type',
			'entity_id',
			'version',
			'snapshot',
			'source',
			'actor_user_id',
			'actor_label',
			'reason',
			'created_at',
			'run_id',
		],
	},
	run_events: {
		reason: 'What a run did, written by the worker.',
		columns: [
			'id',
			'run_id',
			'workspace_id',
			'at',
			'kind',
			'text',
			'data',
		],
	},
	'observability.run_usage': {
		reason: 'Tokens and cost of a run, written by the worker.',
		columns: [
			'run_id',
			'model',
			'source',
			'workspace_id',
			'input_tokens',
			'output_tokens',
			'cache_read_tokens',
			'cache_write_tokens',
			'cost',
			'updated_at',
		],
	},
	'observability.run_spans': {
		reason:
			'Each model turn and tool call of a run, written by the worker.',
		columns: [
			'workspace_id',
			'run_id',
			'conversation_id',
			'span_key',
			'conversation_kind',
			'step_resume',
			'step_position',
			'seq',
			'turn_index',
			'kind',
			'started_at',
			'duration_ms',
			'model',
			'response_model',
			'input_tokens',
			'output_tokens',
			'cache_read_tokens',
			'cache_write_tokens',
			'cost_usd',
			'stop_reason',
			'tool_name',
			'tool_call_id',
			'parent_tool_call_id',
			'turn_key',
			'is_error',
			'error_text',
			'exit_code',
			'input_summary',
			'output_summary',
			'updated_at',
		],
	},
	'observability.run_scores': {
		reason:
			"A judge's verdict on a run for one score, written by the worker.",
		columns: [
			'run_id',
			'definition_id',
			'workspace_id',
			'status',
			'question',
			'reason',
			'judge',
			'input_tokens',
			'output_tokens',
			'cost_usd',
			'source',
			'queued_at',
			'lease_until',
			'scored_at',
		],
	},
	'observability.run_totals': {
		reason:
			'What each run came to, written by the worker when it pauses or ends: the metrics per piece of work and the costs read these.',
		columns: [
			'run_id',
			'workspace_id',
			'work_id',
			'work_started_at',
			'workflow_id',
			'agent_id',
			'factory_id',
			'thread_id',
			'model_id',
			'workflow_version',
			'agent_version',
			'factory_version',
			'task_key',
			'task_title',
			'status',
			'final',
			'finished_at',
			'turns',
			'input_tokens',
			'output_tokens',
			'cache_read_tokens',
			'cache_write_tokens',
			'work_ms',
			'model_cost',
			'sandbox_seconds',
			'sandbox_cost',
			'service_calls',
			'service_cost',
			'interventions',
			'updated_at',
		],
	},
	'observability.run_agent_totals': {
		reason:
			'Model spend per agent within a run, written with the run’s totals.',
		columns: [
			'run_id',
			'agent_id',
			'workspace_id',
			'turns',
			'input_tokens',
			'output_tokens',
			'cache_read_tokens',
			'cache_write_tokens',
			'model_cost',
		],
	},
	connection_models: {
		reason: 'Models a connection was found to offer, by a check.',
		columns: ['connection_id', 'workspace_id', 'model_id'],
	},
	'auth.session': { reason: 'Sign-in state.', columns: 'external' },
	'auth.account': { reason: 'Sign-in state.', columns: 'external' },
	'auth.verification': {
		reason: 'Sign-in state.',
		columns: 'external',
	},
	'auth.invitation': {
		reason:
			'Workspace invitations, their expiry and latest queued email.',
		columns: 'external',
	},
	// A run's Pi Durable state, deleted once the run has finished. The
	// tables and columns are Pi's SQLite layout, keyed by run.
	'durable.runs': {
		reason:
			'The next id and commit sequence of a run’s durable state.',
		columns: 'external',
	},
	'durable.record_ids': {
		reason:
			'Which record type owns each id of a run’s durable state.',
		columns: 'external',
	},
	'durable.conversations': {
		reason: 'A run’s Pi conversations.',
		columns: 'external',
	},
	'durable.entries': {
		reason: 'The entries of a run’s Pi conversations.',
		columns: 'external',
	},
	'durable.tasks': {
		reason: 'A run’s Pi tasks.',
		columns: 'external',
	},
	'durable.submissions': {
		reason: 'What was submitted to a run’s Pi conversations.',
		columns: 'external',
	},
	'durable.documents': {
		reason: 'A run’s Pi documents.',
		columns: 'external',
	},
	'durable.document_revisions': {
		reason:
			'The content of a run’s Pi documents, as a base and deltas.',
		columns: 'external',
	},
} as const satisfies Record<
	string,
	{ readonly reason: string; readonly columns: TableColumns }
>;

/** What starts work. */
export const triggers = {
	now: {
		status: 'offered',
		summary: 'The work runs once, when it is described.',
	},
	schedule: {
		status: 'offered',
		summary: 'Every hour, day or week at a time in a time zone.',
	},
	event: {
		status: 'planned',
		reason: 'Not built.',
		summary: 'Incoming work, such as a new issue.',
	},
} as const satisfies Record<string, Entry>;

export type TriggerId = keyof typeof triggers;

/** What an agent can be given, or a piece of work can need. */
export const abilities = {
	code: {
		status: 'offered',
		summary: 'Reason, and run JavaScript with no files or network.',
	},
	ask_user: {
		status: 'offered',
		summary: 'Stop and ask the person who asked for the work.',
	},
	classify: {
		status: 'offered',
		summary: 'Label or score data against questions.',
	},
	shell: {
		status: 'offered',
		summary: 'Run commands in the run’s own Linux sandbox.',
	},
	files: {
		status: 'offered',
		summary:
			'Write files in /work, the work’s project, kept with the run and for its next run.',
	},
	web: {
		status: 'offered',
		summary:
			'Read web pages: the hosts the sandbox network allows, or any page through a connected service that fetches pages.',
	},
	provider_api: {
		status: 'offered',
		summary:
			'Call a connected model provider from the sandbox, the key held by the gateway.',
	},
	http_service: {
		status: 'offered',
		summary: 'Call a connected HTTP API or GitHub.',
	},
	mcp_service: {
		status: 'offered',
		summary: 'Call the tools of a connected MCP server.',
	},
	github_git: {
		status: 'offered',
		summary: 'Clone, fetch and push a GitHub repository.',
	},
	team: {
		status: 'built',
		reason: 'Only a factory turn has other members to ask.',
		summary: 'Ask other members of a factory, or open a room.',
	},
	standing_input: {
		status: 'planned',
		reason: 'An answer is kept only for the run that asked.',
		summary: 'A value the person gives once, kept for later runs.',
	},
	file_input: {
		status: 'planned',
		reason:
			'A file can be sent only with the request that creates the work (it goes in /work/attachments); saved work cannot ask for one each time it runs.',
		summary: 'A file the person supplies.',
	},
	delivery: {
		status: 'planned',
		reason: 'Notifications are not built.',
		summary: 'Send the result somewhere, or notify someone.',
	},
	web_search: {
		status: 'offered',
		summary: 'Search the web through a connected search service.',
	},
} as const satisfies Record<string, Entry>;

export type AbilityId = keyof typeof abilities;

type ToolEntry = {
	/** Abilities this tool is the way to use. */
	readonly provides: readonly AbilityId[];
	/** A factory member’s allowed tools may name it. */
	readonly member_selectable?: boolean;
	/** Where it is installed, when not in every step. */
	readonly only?: 'generation' | 'factory_turn' | 'team_change';
	/**
	 * The generator may call it from a script, to look at what is
	 * connected before it plans. Only for tools that change nothing.
	 */
	readonly generator_reads?: boolean;
	/** Given exactly when this other tool is: it is made from that binding. */
	readonly with?: 'classify';
};

/** Every tool a conversation can be given, by its name. */
export const tools = {
	codemode: { provides: ['code'] },
	finish_step: { provides: ['ask_user', 'files'] },
	define_workflow: { provides: [], only: 'generation' },
	request_details: { provides: ['ask_user'], only: 'generation' },
	propose_brief: { provides: [], only: 'generation' },
	look_up: { provides: [], only: 'generation' },
	define_factory: { provides: [], only: 'generation' },
	propose_starter_change: { provides: [], only: 'team_change' },
	ask_members: { provides: ['team'], only: 'factory_turn' },
	open_room: { provides: ['team'], only: 'factory_turn' },
	classify: { provides: ['classify'], member_selectable: true },
	// Bound with classify@1: the same binding, asked of many rows.
	classify_rows: { provides: ['classify'], with: 'classify' },
	shell: {
		provides: ['shell', 'files', 'web', 'provider_api'],
		member_selectable: true,
	},
	connections_list: {
		member_selectable: true,
		provides: ['http_service', 'mcp_service'],
		generator_reads: true,
	},
	connection_request: {
		member_selectable: true,
		provides: ['http_service', 'web', 'web_search'],
	},
	mcp_list_tools: {
		member_selectable: true,
		provides: ['mcp_service'],
		generator_reads: true,
	},
	mcp_call_tool: {
		provides: ['mcp_service'],
		member_selectable: true,
	},
	github_git: { provides: ['github_git'], member_selectable: true },
} as const satisfies Record<string, ToolEntry>;

export type ToolName = keyof typeof tools;

/** Capabilities that can be bound to a connection, by name. */
export const capabilities = {
	classify: { version: '1', tool: 'classify' },
	shell: { version: '1', tool: 'shell' },
} as const satisfies Record<
	string,
	{ readonly version: string; readonly tool: ToolName }
>;

export type CapabilityName = keyof typeof capabilities;

/** A capability as `name@version`, the form a binding is named by. */
export type CapabilityKey = {
	[
		Name in CapabilityName
	]: `${Name}@${(typeof capabilities)[Name]['version']}`;
}[CapabilityName];

type AdapterEntry =
	| { readonly kind: 'model' | 'sandbox' }
	| {
			readonly kind: 'service';
			/** Tools a connection with this adapter gives a run. */
			readonly tools: readonly ToolName[];
	  };

/** Every connection adapter the code implements. */
export const adapters = {
	openai: { kind: 'model' },
	anthropic: { kind: 'model' },
	google: { kind: 'model' },
	openrouter: { kind: 'model' },
	mistral: { kind: 'model' },
	groq: { kind: 'model' },
	xai: { kind: 'model' },
	fireworks: { kind: 'model' },
	typesafe: { kind: 'model' },
	github: {
		kind: 'service',
		tools: ['connections_list', 'connection_request', 'github_git'],
	},
	http: {
		kind: 'service',
		tools: ['connections_list', 'connection_request'],
	},
	mcp: {
		kind: 'service',
		tools: ['connections_list', 'mcp_list_tools', 'mcp_call_tool'],
	},
	'docker-gvisor': { kind: 'sandbox' },
	daytona: { kind: 'sandbox' },
	'docker-cloud': { kind: 'sandbox' },
} as const satisfies Record<string, AdapterEntry>;

export type AdapterName = keyof typeof adapters;

type ServiceEntry = {
	/** The adapter a connection to it is saved through. */
	readonly adapter: 'http';
	/** Its endpoint and how it takes the credential. */
	readonly base_url: string;
	readonly auth: 'bearer' | 'header';
	readonly header_name?: string;
	/** A GET path that answers only a valid credential. */
	readonly check_path?: string;
	/**
	 * The request that answers only a valid credential, for a service
	 * with no GET that does: the smallest search it accepts.
	 */
	readonly check_request?: {
		readonly method: 'POST';
		readonly path: string;
		readonly body: Readonly<Record<string, string | number>>;
	};
	/**
	 * What a connection to it lets a step do, by ability, and how: the
	 * request to make with connection_request, relative to `base_url`.
	 */
	readonly offers: readonly {
		readonly ability: AbilityId;
		readonly how: string;
	}[];
};

/**
 * Services the platform knows by name: a connection made from one
 * keeps its id (`connections.config.service`), so a plan can tell
 * what the connection can do. Endpoints and requests were taken from
 * each provider's API on 2026-11-23.
 */
export const services = {
	tavily: {
		adapter: 'http',
		base_url: 'https://api.tavily.com',
		auth: 'bearer',
		check_path: '/usage',
		offers: [
			{
				ability: 'web_search',
				how: 'POST /search with {"query": "..."}',
			},
			{
				ability: 'web',
				how: 'POST /extract with {"urls": ["https://..."]}',
			},
		],
	},
	brave: {
		adapter: 'http',
		base_url: 'https://api.search.brave.com/res/v1',
		auth: 'header',
		header_name: 'X-Subscription-Token',
		check_path: '/web/search?q=werker&count=1',
		offers: [
			{
				ability: 'web_search',
				how: 'GET /web/search?q=... (URL-encode the query)',
			},
		],
	},
	kagi: {
		adapter: 'http',
		base_url: 'https://kagi.com/api/v1',
		auth: 'bearer',
		check_request: {
			method: 'POST',
			path: '/search',
			body: { query: 'werker', limit: 1 },
		},
		offers: [
			{
				ability: 'web_search',
				how: 'POST /search with {"query": "..."}',
			},
		],
	},
	firecrawl: {
		adapter: 'http',
		base_url: 'https://api.firecrawl.dev/v2',
		auth: 'bearer',
		check_path: '/team/credit-usage',
		offers: [
			{
				ability: 'web',
				how: 'POST /scrape with {"url": "https://...", "formats": ["markdown"]}',
			},
			{
				ability: 'web_search',
				how: 'POST /search with {"query": "..."}',
			},
		],
	},
	exa: {
		adapter: 'http',
		base_url: 'https://api.exa.ai',
		auth: 'header',
		header_name: 'x-api-key',
		check_request: {
			method: 'POST',
			path: '/search',
			body: { query: 'werker', numResults: 1 },
		},
		offers: [
			{
				ability: 'web_search',
				how: 'POST /search with {"query": "..."}',
			},
			{
				ability: 'web',
				how: 'POST /contents with {"urls": ["https://..."], "text": true}',
			},
		],
	},
	linkup: {
		adapter: 'http',
		base_url: 'https://api.linkup.so',
		auth: 'bearer',
		check_path: '/v1/credits/balance',
		offers: [
			{
				ability: 'web_search',
				how: 'POST /v1/search with {"q": "...", "depth": "standard", "outputType": "searchResults"}',
			},
		],
	},
} as const satisfies Record<string, ServiceEntry>;

export type ServiceId = keyof typeof services;

type ServiceAdapter = {
	[Name in AdapterName]: (typeof adapters)[Name] extends {
		readonly kind: 'service';
	}
		? Name
		: never;
}[AdapterName];

/** Adapters whose connections an agent acts through. */
export const service_adapters = [
	'github',
	'http',
	'mcp',
] as const satisfies readonly ServiceAdapter[];
