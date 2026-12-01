import {
	list_audit_events,
	list_audit_events_page,
	list_instance_audit_events,
	read_sandbox_time,
	record_audit_event,
	type AuditFilter,
	type Db,
} from '@werkerai/db';
import {
	audit_entity_types,
	audit_groups,
	type AuditData,
	type AuditEntityType,
	type AuditEventInput,
	type ListQuery,
} from '@werkerai/domain';

/** The signed-in person an action is recorded against. */
export type AuditActor = {
	user_id: string | null;
	email: string | null;
};

/** What a person did, without who: `record_action` adds that. */
export type UserAction = Omit<
	AuditEventInput,
	'source' | 'actor_user_id' | 'actor_label'
>;

/**
 * Records what a signed-in person just did, in a workspace's audit log or
 * (with a null workspace) the instance's. Call it after the action
 * succeeded. It never throws: see `record_audit_event`.
 */
export function record_action(
	db: Db,
	workspace_id: string | null,
	actor: AuditActor,
	action: UserAction,
) {
	return record_audit_event(db, workspace_id, {
		...action,
		source: 'user',
		actor_user_id: actor.user_id,
		actor_label: actor.email,
	});
}

/**
 * Records what Werker itself did (a schedule, an operator script), in
 * a workspace's audit log. It never throws: see `record_audit_event`.
 */
export function record_system_action(
	db: Db,
	workspace_id: string,
	action: UserAction,
) {
	return record_audit_event(db, workspace_id, {
		...action,
		source: 'system',
	});
}

const run_messages = {
	'run.queued': 'Started run',
	'run.cancelled': 'Stopped run',
	'run.answered': 'Answered run',
} as const;

/** What a command-line script can do to a run. */
export type ScriptRunAction = keyof typeof run_messages;

/**
 * Records that a command-line script (`enqueue`, an eval) started,
 * stopped or answered a run. The script's name goes in `data.script`.
 * The web app records its own runs; this is only for scripts.
 */
export function record_script_run(
	db: Db,
	workspace_id: string,
	script: string,
	action: ScriptRunAction,
	run_id: string,
	data: AuditData = {},
) {
	const label = run_id.slice(0, 8);

	return record_system_action(db, workspace_id, {
		action,
		message: `${run_messages[action]} ${label} from ${script}.`,
		entities: [{ type: 'run', id: run_id, label, role: 'primary' }],
		data: { ...data, script },
	});
}

const is_entity_type = (value: string): value is AuditEntityType =>
	audit_entity_types.some((type) => type === value);

/**
 * A workspace's audit events, newest first: optionally only one group
 * (`sandbox`, `connection`, …), only those touching one thing, and
 * from `before` (an event ID) onwards for the next page. Unknown
 * filter values are ignored, not errors.
 */
export function list_audit(
	db: Db,
	workspace_id: string,
	filter: {
		group?: string | undefined;
		entity_type?: string | undefined;
		entity_id?: string | undefined;
		before?: string | undefined;
		limit?: number | undefined;
	} = {},
) {
	const checked: AuditFilter = {
		group:
			filter.group && audit_groups.includes(filter.group)
				? filter.group
				: undefined,
		entity:
			filter.entity_type &&
			filter.entity_id &&
			is_entity_type(filter.entity_type)
				? { type: filter.entity_type, id: filter.entity_id }
				: undefined,
		before:
			filter.before && /^[0-9a-f-]{36}$/i.test(filter.before)
				? filter.before
				: undefined,
		limit: filter.limit,
	};

	return list_audit_events(db, workspace_id, checked);
}

/**
 * One page of a workspace's audit events, searched, filtered and sorted
 * in the database; with a thing's type and ID, only the events
 * touching it. An unknown type is ignored, not an error.
 */
export function list_audit_page(
	db: Db,
	workspace_id: string,
	about: {
		entity_type?: string | undefined;
		entity_id?: string | undefined;
	},
	query: ListQuery,
) {
	return list_audit_events_page(
		db,
		workspace_id,
		about.entity_type &&
			about.entity_id &&
			is_entity_type(about.entity_type)
			? { type: about.entity_type, id: about.entity_id }
			: undefined,
		query,
	);
}

/**
 * The instance's own events (its shared settings). The caller has
 * checked that the user is an instance admin.
 */
export function list_instance_audit(db: Db, limit?: number) {
	return list_instance_audit_events(db, limit);
}

/** Sandbox time per run for a workspace over the last `days` days. */
export function get_sandbox_time(
	db: Db,
	workspace_id: string,
	days = 30,
) {
	return read_sandbox_time(
		db,
		workspace_id,
		new Date(Date.now() - days * 24 * 60 * 60 * 1000),
	);
}
