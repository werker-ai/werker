import type {
	AuditEntityType,
	AuditEvent,
	AuditEventInput,
	ListQuery,
} from '@werkerai/domain';
import type { Db } from './client/client.ts';
import { read_list_page } from './list-page.ts';

/** An event's columns with its entities gathered beside it. */
const event_columns = `e.id, e.workspace_id, e.at, e.action, e.source,
	e.actor_user_id, e.actor_label, e.level, e.message, e.data,
	coalesce((
		SELECT jsonb_agg(jsonb_build_object(
			'type', x.entity_type, 'id', x.entity_id,
			'label', x.label, 'role', x.entity_role)
			ORDER BY x.entity_role, x.entity_type)
		FROM audit_event_entities x WHERE x.event_id = e.id
	), '[]'::jsonb) AS entities`;

/**
 * Adds an event to a workspace's audit log, with the things it touched.
 * Throws if it cannot be written; see `record_audit_event`.
 */
export function insert_audit_event(
	db: Db,
	workspace_id: string,
	event: AuditEventInput,
) {
	return db.with_workspace(workspace_id, async (client) => {
		const { rows } = await client.query<{ id: string }>(
			`INSERT INTO audit_events
			   (workspace_id, action, source, actor_user_id, actor_label,
			    level, message, data)
			 VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
			 RETURNING id`,
			[
				workspace_id,
				event.action,
				event.source,
				event.actor_user_id ?? null,
				event.actor_label ?? null,
				event.level ?? 'info',
				event.message,
				event.data ?? {},
			],
		);

		const id = rows[0]?.id;

		if (!id) throw new Error('The audit event was not saved.');

		await client.query(
			`INSERT INTO audit_event_entities
			   (event_id, workspace_id, entity_type, entity_id, label,
			    entity_role)
			 SELECT $1, $2, e->>'type', e->>'id', e->>'label', e->>'role'
			 FROM jsonb_array_elements($3::jsonb) AS e
			 ON CONFLICT DO NOTHING`,
			[
				id,
				workspace_id,
				JSON.stringify(
					event.entities.map((entity) => ({
						type: entity.type,
						id: entity.id,
						label: entity.label,
						role: entity.role ?? 'related',
					})),
				),
			],
		);

		return id;
	});
}

/**
 * Adds an event of the whole instance (its shared settings). The
 * caller has checked that the user is an instance admin.
 */
export async function insert_instance_audit_event(
	db: Db,
	event: AuditEventInput,
) {
	await db.query('SELECT record_instance_audit_event($1)', [event]);
}

/**
 * Writes an audit event and never throws: what was done has already
 * happened, so a log that cannot be written is reported on the
 * console, not turned into a failed action or a failed run. A null
 * workspace writes an instance event.
 */
export async function record_audit_event(
	db: Db,
	workspace_id: string | null,
	event: AuditEventInput,
) {
	try {
		if (workspace_id)
			await insert_audit_event(db, workspace_id, event);
		else await insert_instance_audit_event(db, event);
	} catch (cause) {
		console.error(
			`audit event ${event.action} was not recorded: ${cause instanceof Error ? cause.message : String(cause)}`,
		);
	}
}

export type AuditFilter = {
	/** Only events about this kind of thing: an action's first part. */
	readonly group?: string | undefined;
	/** Only events that touched this thing. */
	readonly entity?:
		| { readonly type: AuditEntityType; readonly id: string }
		| undefined;
	/** Only events older than this one (an event ID), for the next page. */
	readonly before?: string | undefined;
	readonly limit?: number | undefined;
};

/** A workspace's audit events, newest first. */
export function list_audit_events(
	db: Db,
	workspace_id: string,
	filter: AuditFilter = {},
) {
	return db.with_workspace(workspace_id, async (client) => {
		const { rows } = await client.query<AuditEvent>(
			`SELECT ${event_columns}
			 FROM audit_events e
			 WHERE ($1::text IS NULL OR e.action LIKE $1 || '.%')
			   AND ($2::text IS NULL OR EXISTS (
			     SELECT 1 FROM audit_event_entities x
			     WHERE x.event_id = e.id
			       AND x.entity_type = $2 AND x.entity_id = $3))
			   AND ($4::uuid IS NULL OR (e.at, e.id) < (
			     SELECT b.at, b.id FROM audit_events b WHERE b.id = $4))
			 ORDER BY e.at DESC, e.id DESC
			 LIMIT $5`,
			[
				filter.group ?? null,
				filter.entity?.type ?? null,
				filter.entity?.id ?? null,
				filter.before ?? null,
				Math.min(Math.max(filter.limit ?? 50, 1), 200),
			],
		);

		return rows;
	});
}

// The run an event belongs to, as the list shows and sorts it.
const event_run = `(SELECT min(x.label) FROM audit_event_entities x
	WHERE x.event_id = e.id AND x.entity_type = 'run')`;

/**
 * One page of a workspace's audit events, newest first unless sorted;
 * with `entity`, only those touching that thing. The search looks in an
 * event's message, action, who did it, its facts and the labels of the
 * things it touched.
 */
export function list_audit_events_page(
	db: Db,
	workspace_id: string,
	entity: AuditFilter['entity'],
	query: ListQuery,
) {
	return db.with_workspace(workspace_id, (client) =>
		read_list_page<AuditEvent>(
			client,
			{
				select: event_columns,
				from: 'audit_events e',
				where: `($1::text IS NULL OR EXISTS (
					SELECT 1 FROM audit_event_entities x
					WHERE x.event_id = e.id
					  AND x.entity_type = $1 AND x.entity_id = $2))`,
				params: [entity?.type ?? null, entity?.id ?? null],
				search: [
					'e.message',
					'e.action',
					'e.actor_label',
					'e.source',
					'e.data::text',
					`(SELECT string_agg(x.label, ' ') FROM audit_event_entities x
					  WHERE x.event_id = e.id)`,
				],
				filters: {
					who: 'coalesce(e.actor_label, e.source)',
					kind: "split_part(e.action, '.', 1)",
				},
				sorts: {
					when: 'e.at',
					who: 'coalesce(e.actor_label, e.source)',
					kind: "split_part(e.action, '.', 1)",
					what: 'e.message',
					run: event_run,
				},
				order: 'e.at DESC, e.id DESC',
			},
			query,
		),
	);
}

/** The instance's own audit events, newest first. */
export async function list_instance_audit_events(db: Db, limit = 50) {
	const { rows } = await db.query<{ event: AuditEvent }>(
		'SELECT event FROM list_instance_audit_events($1)',
		[Math.min(Math.max(limit, 1), 200)],
	);

	return rows.map((row) => row.event);
}

/** How long a run's sandbox existed and ran, from its audit events. */
export type SandboxTime = {
	readonly run_id: string;
	readonly sandbox: string;
	readonly adapter: string | null;
	/** Seconds between a start (or create) and the stop or delete after it. */
	readonly running_seconds: number;
	readonly created_at: string | null;
	readonly deleted_at: string | null;
};

/**
 * Sandbox time per run for a workspace since `since`: each stretch from
 * `sandbox.created` or `sandbox.started` to the next `sandbox.stopped`
 * or `sandbox.deleted` of the same sandbox. A sandbox still running
 * counts up to now.
 */
export function read_sandbox_time(
	db: Db,
	workspace_id: string,
	since: Date,
) {
	return db.with_workspace(workspace_id, async (client) => {
		const { rows } = await client.query<SandboxTime>(
			`WITH marks AS (
			   SELECT s.entity_id AS sandbox, r.entity_id AS run_id,
			          e.action, e.at, e.data->>'adapter' AS adapter,
			          lead(e.at) OVER (
			            PARTITION BY s.entity_id ORDER BY e.at, e.id) AS next_at
			   FROM audit_events e
			   JOIN audit_event_entities s
			     ON s.event_id = e.id AND s.entity_type = 'sandbox'
			   LEFT JOIN audit_event_entities r
			     ON r.event_id = e.id AND r.entity_type = 'run'
			   WHERE e.action LIKE 'sandbox.%' AND e.at >= $1
			 )
			 SELECT max(run_id) AS run_id, sandbox, max(adapter) AS adapter,
			        coalesce(sum(extract(epoch FROM
			          coalesce(next_at, now()) - at)) FILTER (
			            WHERE action IN ('sandbox.created', 'sandbox.started')
			          ), 0)::float AS running_seconds,
			        min(at) FILTER (WHERE action = 'sandbox.created') AS created_at,
			        max(at) FILTER (WHERE action = 'sandbox.deleted') AS deleted_at
			 FROM marks
			 GROUP BY sandbox
			 ORDER BY min(at) DESC`,
			[since],
		);

		return rows;
	});
}
