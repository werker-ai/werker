import type { Queryable } from '../client/client.ts';
import type { AskTarget } from './turn-room.ts';

/** The reply travels back up the chain of asking turns, across rooms.
 * Those members already get it through join_asker; don't queue them again.
 */
export async function ask_listeners(
	client: Queryable,
	run_id: string,
	factory_id: string,
	sender_id: string,
	recipients: readonly AskTarget[],
	listeners: readonly AskTarget[],
) {
	const targets = recipients.map((item) => item.agent_id);

	const members = await client.query<{
		agent_id: string;
		model_id: string;
	}>(
		'SELECT agent_id, model_id FROM factory_members WHERE factory_id = $1 AND agent_id::text = ANY($2::text[]) AND removed_at IS NULL',
		[factory_id, targets],
	);

	if (
		recipients.some(
			(item) =>
				members.rows.find((row) => row.agent_id === item.agent_id)
					?.model_id !== item.model_id,
		)
	)
		throw new Error('No such member in this team.');

	const { rows } = await client.query<{ agent_id: string }>(
		`
		WITH RECURSIVE waiting AS (
			SELECT p.run_id, p.agent_id, p.parent_run_id
			FROM factory_turns t JOIN factory_turns p ON p.run_id = t.parent_run_id
			WHERE t.run_id = $1
			UNION ALL
			SELECT p.run_id, p.agent_id, p.parent_run_id FROM waiting w
			JOIN factory_turns p ON p.run_id = w.parent_run_id
		)
		SELECT DISTINCT agent_id FROM waiting`,
		[run_id],
	);

	const waiting = new Set(rows.map((row) => row.agent_id));

	if (targets.some((id) => waiting.has(id)))
		throw new Error(
			'A member you addressed is already waiting for your reply. Finish this step with your answer; it will reach them without another ask.',
		);

	return listeners.filter(
		(item) =>
			!waiting.has(item.agent_id) &&
			item.agent_id !== sender_id &&
			!targets.includes(item.agent_id),
	);
}
