import type { ListeningTurn } from '@werkerai/domain';
import type { Db } from '../client/client.ts';

/**
 * What a listening turn's member reads: the message, who wrote it and
 * who it addresses, and the member's own role and responsibilities.
 * Null when the run is not a listening turn.
 */
export function read_listening_turn(
	db: Db,
	workspace_id: string,
	run_id: string,
): Promise<ListeningTurn | null> {
	return db.with_workspace(workspace_id, async (client) => {
		const { rows } = await client.query<ListeningTurn>(
			`SELECT
			   json_build_object('from', coalesce(au.name, 'User'),
			                     'content', msg.content) AS message,
			   json_build_object('name', a.name, 'role', coalesce(m.role, 'member'),
			                     'responsibilities', coalesce(m.responsibilities, '')) AS member,
			   coalesce((
			     SELECT json_agg(json_build_object('name', ra.name, 'role', rm.role,
			                                       'responsibilities', rm.responsibilities)
			                     ORDER BY ra.name)
			     FROM unnest(msg.recipients) AS r(id)
			     JOIN agents ra ON ra.id = r.id
			     LEFT JOIN factory_members rm ON rm.factory_id = t.factory_id AND rm.agent_id = r.id
			   ), '[]'::json) AS addressed
			 FROM factory_turns t
			 JOIN factory_messages msg ON msg.id = t.message_id
			 LEFT JOIN agents au ON au.id = msg.author_agent_id
			 JOIN agents a ON a.id = t.agent_id
			 LEFT JOIN factory_members m ON m.factory_id = t.factory_id AND m.agent_id = t.agent_id
			 WHERE t.run_id = $1 AND t.listening`,
			[run_id],
		);

		return rows[0] ?? null;
	});
}
