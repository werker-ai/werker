import {
	list_audit_events,
	list_instance_audit_events,
	read_sandbox_time,
	record_audit_event,
	type AuditFilter,
	type Db,
} from '@werkerai/db';
import {
	audit_entity_types,
	audit_groups,
	type AuditEntityType,
	type AuditEventInput,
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
 * Records what a signed-in person just did, in a tenant's audit log or
 * (with a null tenant) the instance's. Call it after the action
 * succeeded. It never throws: see `record_audit_event`.
 */
export function record_action(
	db: Db,
	tenant_id: string | null,
	actor: AuditActor,
	action: UserAction,
) {
	return record_audit_event(db, tenant_id, {
		...action,
		source: 'user',
		actor_user_id: actor.user_id,
		actor_label: actor.email,
	});
}

const is_entity_type = (value: string): value is AuditEntityType =>
	audit_entity_types.some((type) => type === value);

/**
 * A tenant's audit events, newest first: optionally only one group
 * (`sandbox`, `connection`, …), only those touching one thing, and
 * from `before` (an event ID) onwards for the next page. Unknown
 * filter values are ignored, not errors.
 */
export function list_audit(
	db: Db,
	tenant_id: string,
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

	return list_audit_events(db, tenant_id, checked);
}

/**
 * The instance's own events (its shared settings). The caller has
 * checked that the user is an instance admin.
 */
export function list_instance_audit(db: Db, limit?: number) {
	return list_instance_audit_events(db, limit);
}

/** Sandbox time per run for a tenant over the last `days` days. */
export function get_sandbox_time(
	db: Db,
	tenant_id: string,
	days = 30,
) {
	return read_sandbox_time(
		db,
		tenant_id,
		new Date(Date.now() - days * 24 * 60 * 60 * 1000),
	);
}
