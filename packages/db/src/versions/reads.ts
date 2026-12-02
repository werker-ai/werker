import type {
	DefinitionVersion,
	VersionedEntity,
} from '@werkerai/domain';
import type { Db } from '../client/client.ts';

const version_columns = `id, entity_type, entity_id, version, snapshot,
	source, actor_user_id, actor_label, reason, run_id, created_at::text`;

/**
 * A definition's versions, newest first, and the current names of the
 * agents its workflow steps name (a step's snapshot holds only the
 * agent's ID). At most `limit` versions.
 */
export function list_definition_versions(
	db: Db,
	workspace_id: string,
	entity: VersionedEntity,
	limit = 100,
) {
	return db.with_workspace(workspace_id, async (client) => {
		const { rows: versions } = await client.query<DefinitionVersion>(
			`SELECT ${version_columns} FROM definition_versions
			 WHERE entity_type = $1 AND entity_id = $2
			 ORDER BY version DESC LIMIT $3`,
			[entity.type, entity.id, Math.min(Math.max(limit, 1), 500)],
		);

		const agent_ids = new Set(
			versions.flatMap(({ snapshot }) =>
				'steps' in snapshot
					? snapshot.steps.map((step) => step.agent_id)
					: [],
			),
		);

		const { rows: agents } = agent_ids.size
			? await client.query<{ id: string; name: string }>(
					'SELECT id, name FROM agents WHERE id = ANY($1::uuid[])',
					[[...agent_ids]],
				)
			: { rows: [] };

		return {
			versions,
			agent_names: Object.fromEntries(
				agents.map((agent) => [agent.id, agent.name]),
			),
		};
	});
}

/** One version of a definition; undefined if absent. */
export function get_definition_version(
	db: Db,
	workspace_id: string,
	entity: VersionedEntity,
	version: number,
) {
	return db.with_workspace(workspace_id, async (client) => {
		const { rows } = await client.query<DefinitionVersion>(
			`SELECT ${version_columns} FROM definition_versions
			 WHERE entity_type = $1 AND entity_id = $2 AND version = $3`,
			[entity.type, entity.id, version],
		);

		return rows[0];
	});
}
