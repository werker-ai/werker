/**
 * The audit log: one append-only record of what people, the system
 * and agents did, with the things each event touched. Everything that
 * changes a workspace's setup or costs money is written here, so one
 * place answers "what happened to this, and who did it".
 */

/** Every action the audit log records, as `thing.what_happened`. */
export const audit_actions = [
	'connection.saved',
	'connection.removed',
	'member.added',
	'member.invited',
	'member.invitation_canceled',
	'member.role_changed',
	'member.removed',
	'role.permission_changed',
	'role.permissions_reset',
	'workspace.renamed',
	'instance.settings_changed',
	'instance.sandbox_key_saved',
	'instance.sandbox_key_removed',
	'instance.email_saved',
	'instance.email_removed',
	'instance.prices_changed',
	'instance.retention_changed',
	'run.queued',
	'run.cancelled',
	'run.answered',
	'run.archived',
	'run.restored',
	'sandbox.created',
	'sandbox.started',
	'sandbox.stopped',
	'sandbox.deleted',
	'shell.ran',
	'service.called',
	'mcp.called',
	'agent.saved',
	'agent.equipment_discarded',
	'workflow.saved',
	'schedule.saved',
	'schedule.deleted',
	'factory.saved',
	'factory.member_changed',
	'factory.teams_changed',
	'factory.starter_created',
	'factory.starter_updated',
	'factory.starter_deleted',
	'factory.starter_change_queued',
	'factory.starter_change_proposed',
	'factory.starter_change_failed',
	'factory.starter_changed',
	'factory.starter_change_discarded',
	'factory.member_removed',
	'factory.deleted',
	'factory.archived',
	'factory.restored',
	'agent.archived',
	'agent.restored',
	'agent.deleted',
	'workflow.archived',
	'workflow.restored',
	'workflow.deleted',
	'factory.message_sent',
	'models.allowed_changed',
	'models.classifier_changed',
	'models.dictation_changed',
	'models.planning_changed',
	'project.preview_started',
	'project.preview_stopped',
	'project.deleted',
	'score.saved',
	'score.backfill_queued',
	'session.signed_in',
	'session.signed_out',
	'session.sign_in_failed',
	'api_key.created',
	'api_key.revoked',
] as const;

export type AuditAction = (typeof audit_actions)[number];

/** The kinds of thing an event can touch. */
export const audit_entity_types = [
	'run',
	'sandbox',
	'connection',
	'member',
	'role',
	'instance',
	'agent',
	'workflow',
	'schedule',
	'factory',
	'score',
	'project',
	'thread',
	'api_key',
] as const;

export type AuditEntityType = (typeof audit_entity_types)[number];

/**
 * Who did it: a signed-in person, Werker itself (a worker's sweep, a
 * schedule), or an agent acting inside a run.
 */
export type AuditSource = 'user' | 'system' | 'agent';

export type AuditLevel = 'info' | 'warning' | 'error';

/** A thing an event touched: `primary` is what the event is about. */
export type AuditEntity = {
	readonly type: AuditEntityType;
	readonly id: string;
	/** What to show for it: a name, never a secret. */
	readonly label: string;
	readonly role?: 'primary' | 'related';
};

/** Numbers and short facts beside the message, such as a duration. */
export type AuditData = Readonly<
	Record<string, string | number | boolean | null>
>;

/** An event as it is written. */
export type AuditEventInput = {
	readonly action: AuditAction;
	readonly source: AuditSource;
	/** The person who did it, for `user` events. */
	readonly actor_user_id?: string | null;
	/** Their email as it was then: it outlives the user. */
	readonly actor_label?: string | null;
	readonly level?: AuditLevel;
	/** One plain sentence. */
	readonly message: string;
	readonly entities: readonly AuditEntity[];
	readonly data?: AuditData;
};

/** An event as it is read back. */
export type AuditEvent = {
	readonly id: string;
	/** Null for an event of the whole instance. */
	readonly workspace_id: string | null;
	readonly at: string;
	readonly action: AuditAction;
	readonly source: AuditSource;
	readonly actor_user_id: string | null;
	readonly actor_label: string | null;
	readonly level: AuditLevel;
	readonly message: string;
	readonly data: AuditData;
	readonly entities: readonly Required<AuditEntity>[];
};

/** The part of an action before the dot: what kind of thing it is about. */
export const audit_groups = [
	...new Set(
		audit_actions.map((action) => action.split('.')[0] ?? ''),
	),
];
