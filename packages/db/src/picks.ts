import { service_adapters } from '@werkerai/domain';
import type { Db } from './client/client.ts';

/** The IDs a description mentioned, by what they are. */
export type PickIds = {
	connection_ids: readonly string[];
	agent_ids: readonly string[];
	workflow_ids: readonly string[];
	project_id: string | null;
	starter_id: string | null;
};

/** What of the picked things the workspace has now. */
export type PickedThings = {
	/** Connected services, never a model provider's connection. */
	connections: {
		id: string;
		name: string;
		adapter: string;
		/** The registry service it was made from, when it was. */
		service: string | null;
	}[];
	/** Saved agents that can run by themselves: no factory's member. */
	agents: { id: string; name: string; instructions: string }[];
	workflows: {
		id: string;
		name: string;
		steps: { name: string; agent: string; instructions: string }[];
	}[];
	project: { id: string; name: string; file_count: number } | null;
	starter: { id: string; name: string } | null;
};

/**
 * The picked things as the workspace has them now, each in the order it
 * was picked. One that is gone, or is another workspace's, is left out:
 * the caller decides whether that is a mistake.
 */
export function read_picks(
	db: Db,
	workspace_id: string,
	ids: PickIds,
): Promise<PickedThings> {
	return db.with_workspace(workspace_id, async (client) => {
		const connections = await client.query<
			PickedThings['connections'][number]
		>(
			`SELECT c.id, coalesce(c.name, c.adapter) AS name, c.adapter,
			        c.config->>'service' AS service
			 FROM connections c
			 WHERE c.id = ANY($1::uuid[]) AND c.adapter = ANY($2)
			 AND c.deleted_at IS NULL
			 ORDER BY array_position($1::uuid[], c.id)`,
			[ids.connection_ids, [...service_adapters]],
		);

		const agents = await client.query<PickedThings['agents'][number]>(
			`SELECT a.id, a.name, left(a.instructions, 240) AS instructions
			 FROM agents a
			 WHERE a.archived_at IS NULL AND a.id = ANY($1::uuid[]) AND NOT EXISTS (
			   SELECT 1 FROM factory_members m WHERE m.agent_id = a.id
			 )
			 ORDER BY array_position($1::uuid[], a.id)`,
			[ids.agent_ids],
		);

		const workflows = await client.query<
			PickedThings['workflows'][number]
		>(
			`SELECT w.id, w.name, coalesce((
			   SELECT jsonb_agg(jsonb_build_object(
			     'name', s.name, 'agent', a.name,
			     'instructions', s.instructions) ORDER BY s.position)
			   FROM workflow_steps s JOIN agents a ON a.id = s.agent_id
			   WHERE s.workflow_id = w.id), '[]') AS steps
			 FROM workflows w WHERE w.archived_at IS NULL AND w.id = ANY($1::uuid[])
			 ORDER BY array_position($1::uuid[], w.id)`,
			[ids.workflow_ids],
		);

		const project = ids.project_id
			? await client.query<NonNullable<PickedThings['project']>>(
					'SELECT id, name, file_count FROM projects WHERE id = $1',
					[ids.project_id],
				)
			: undefined;

		const starter = ids.starter_id
			? await client.query<NonNullable<PickedThings['starter']>>(
					'SELECT id, name FROM factory_starters WHERE id = $1',
					[ids.starter_id],
				)
			: undefined;

		return {
			connections: connections.rows,
			agents: agents.rows,
			workflows: workflows.rows,
			project: project?.rows[0] ?? null,
			starter: starter?.rows[0] ?? null,
		};
	});
}

/** Everything of a workspace a description on /new can mention. */
export function list_pickable(db: Db, workspace_id: string) {
	return db.with_workspace(workspace_id, async (client) => {
		const connections = await client.query<
			PickedThings['connections'][number]
		>(
			`SELECT c.id, coalesce(c.name, c.adapter) AS name, c.adapter,
			        c.config->>'service' AS service
			 FROM connections c
			 WHERE c.adapter = ANY($1) AND c.deleted_at IS NULL
			 ORDER BY c.created_at`,
			[[...service_adapters]],
		);

		const agents = await client.query<{ id: string; name: string }>(
			`SELECT a.id, a.name FROM agents a
			 WHERE a.archived_at IS NULL AND NOT EXISTS (
			   SELECT 1 FROM factory_members m WHERE m.agent_id = a.id
			 )
			 ORDER BY a.created_at DESC LIMIT 200`,
		);

		const workflows = await client.query<{
			id: string;
			name: string;
		}>(
			`SELECT w.id, w.name FROM workflows w WHERE w.archived_at IS NULL
			 ORDER BY w.created_at DESC LIMIT 200`,
		);

		const projects = await client.query<{ id: string; name: string }>(
			`SELECT p.id, p.name FROM projects p
			 ORDER BY p.updated_at DESC, p.id LIMIT 200`,
		);

		// Its teams' names in order, for the hint beside a starter.
		const starters = await client.query<{
			id: string;
			name: string;
			teams: string[];
		}>(
			`SELECT s.id, s.name,
			        ARRAY(SELECT t ->> 'name' FROM jsonb_array_elements(s.teams) t) AS teams
			 FROM factory_starters s
			 ORDER BY lower(s.name), s.created_at, s.id LIMIT 200`,
		);

		return {
			connections: connections.rows,
			agents: agents.rows,
			workflows: workflows.rows,
			projects: projects.rows,
			starters: starters.rows,
		};
	});
}
