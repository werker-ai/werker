import type { Queryable } from '../client/client.ts';

export const same_members = (
	a: readonly string[],
	b: readonly string[],
) => a.length === b.length && a.every((id) => b.includes(id));

/**
 * What a message already sent to a room with this key set off;
 * undefined when none was. Throws when it was a different message.
 */
export async function sent_before(
	client: Queryable,
	thread_id: string,
	message: {
		idempotency_key: string;
		content: string;
		recipients: readonly string[];
	},
) {
	const { rows } = await client.query<{
		id: string;
		content: string;
		recipients: string[];
	}>(
		'SELECT id, content, recipients FROM factory_messages WHERE thread_id = $1 AND idempotency_key = $2',
		[thread_id, message.idempotency_key],
	);

	const prior = rows[0];

	if (!prior) return undefined;

	if (
		prior.content !== message.content ||
		!same_members(prior.recipients, message.recipients)
	)
		throw new TypeError(
			'Idempotency key already used for a different message.',
		);

	const turns = await client.query<{ run_id: string }>(
		'SELECT run_id FROM factory_turns WHERE message_id = $1 AND parent_run_id IS NULL AND continues_run_id IS NULL AND NOT listening',
		[prior.id],
	);

	return {
		message_id: prior.id,
		run_ids: turns.rows.map((row) => row.run_id),
	};
}
