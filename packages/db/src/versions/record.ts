import type { ChangeAuthor, VersionedEntity } from '@werkerai/domain';
import type { Queryable } from '../client.ts';
import { read_snapshot } from './snapshots.ts';

/** A change nobody is named for is Werker's own. */
const werker: ChangeAuthor = { source: 'system' };

/**
 * Saves a definition as it is now as its next version, in the
 * caller's transaction: call it after the write. The first call for a
 * definition makes version 1. Returns the new version's number, or
 * null when nothing was saved: the definition is as its latest
 * version has it, or it does not exist.
 */
export async function record_version(
	client: Queryable,
	tenant_id: string,
	entity: VersionedEntity,
	by: ChangeAuthor = werker,
) {
	const snapshot = await read_snapshot(client, entity);

	if (!snapshot) return null;

	// One writer per definition at a time, so two never take the same number.
	await client.query(
		'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
		[`definition_versions:${entity.type}:${entity.id}`],
	);

	const { rows } = await client.query<{ version: number }>(
		`WITH latest AS (
		   SELECT version, snapshot FROM definition_versions
		   WHERE entity_type = $2 AND entity_id = $3
		   ORDER BY version DESC LIMIT 1
		 )
		 INSERT INTO definition_versions
		   (tenant_id, entity_type, entity_id, version, snapshot, source,
		    actor_user_id, actor_label, reason, run_id)
		 SELECT $1, $2, $3, coalesce((SELECT version FROM latest), 0) + 1,
		        $4::jsonb, $5, $6, $7, $8, $9::uuid
		 WHERE NOT EXISTS (
		   SELECT 1 FROM latest WHERE latest.snapshot = $4::jsonb)
		 RETURNING version`,
		[
			tenant_id,
			entity.type,
			entity.id,
			JSON.stringify(snapshot),
			by.source,
			by.actor_user_id ?? null,
			by.actor_label ?? null,
			by.reason?.trim() || null,
			by.run_id ?? null,
		],
	);

	return rows[0]?.version ?? null;
}

/**
 * Records an agent's next version and, as a factory's snapshot holds
 * its members' names and instructions, that of each factory it is a
 * member of. `factories_by` is who and why for those factories'
 * versions, when the agent's own reason would be wrong for them (a
 * restore of the agent is not a restore of the factory). Returns the
 * agent's new version number, or null.
 */
export async function record_agent_versions(
	client: Queryable,
	tenant_id: string,
	agent_id: string,
	by?: ChangeAuthor,
	factories_by: ChangeAuthor | undefined = by,
) {
	const version = await record_version(
		client,
		tenant_id,
		{ type: 'agent', id: agent_id },
		by,
	);

	const { rows } = await client.query<{ factory_id: string }>(
		'SELECT factory_id FROM factory_members WHERE agent_id = $1 ORDER BY factory_id',
		[agent_id],
	);

	for (const { factory_id } of rows)
		await record_version(
			client,
			tenant_id,
			{ type: 'factory', id: factory_id },
			factories_by,
		);

	return version;
}

/**
 * Records a factory's next version and, as an agent's snapshot holds
 * its place in the factory, that of each member agent. `members_by`
 * is who and why for those agents' versions, when the factory's own
 * reason would be wrong for them. Returns the factory's new version
 * number, or null.
 */
export async function record_factory_versions(
	client: Queryable,
	tenant_id: string,
	factory_id: string,
	by?: ChangeAuthor,
	members_by: ChangeAuthor | undefined = by,
) {
	const { rows } = await client.query<{ agent_id: string }>(
		'SELECT agent_id FROM factory_members WHERE factory_id = $1 AND removed_at IS NULL ORDER BY agent_id',
		[factory_id],
	);

	for (const { agent_id } of rows)
		await record_version(
			client,
			tenant_id,
			{ type: 'agent', id: agent_id },
			members_by,
		);

	return record_version(
		client,
		tenant_id,
		{ type: 'factory', id: factory_id },
		by,
	);
}

/**
 * Before a change: when a definition has no version yet (it was saved
 * before versions were kept, or by SQL that does not record them, or
 * it is a role preset the tenant has not edited), saves it as it is
 * as version 1, so the change can be compared with it and undone.
 */
export async function record_baseline(
	client: Queryable,
	tenant_id: string,
	entity: VersionedEntity,
) {
	const recorded = await client.query(
		`SELECT 1 FROM definition_versions
		 WHERE entity_type = $1 AND entity_id = $2 LIMIT 1`,
		[entity.type, entity.id],
	);

	if (recorded.rowCount) return;

	await record_version(client, tenant_id, entity, {
		source: 'system',
		reason: 'As it was before its first recorded change',
	});
}
