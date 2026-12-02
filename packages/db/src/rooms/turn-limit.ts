import { factory_default_turn_limit } from '@werkerai/domain';
import type { Queryable } from '../client/client.ts';

/**
 * Turns a user message's wave has taken: those queued, plus those its
 * asks not yet sent will queue (each member asked or reading, and the
 * asker's follow-up). Asks in one wave can be saved side by side, so
 * counting only queued turns would let them pass the limit together.
 */
const used_sql = `SELECT
	(SELECT count(*)::int FROM factory_turns WHERE wave_id = $1)
	+ (SELECT coalesce(sum(jsonb_array_length(a.targets) + jsonb_array_length(a.listeners) + 1), 0)::int
	   FROM factory_asks a JOIN factory_turns t ON t.run_id = a.run_id
	   WHERE t.wave_id = $1 AND a.message_id IS NULL AND a.run_id <> $3) AS count,
	(SELECT turn_limit FROM factories WHERE id = $2) AS turn_limit`;

/**
 * Refuses an ask that would take the wave past its turn limit: one
 * turn for each member asked or reading, and one for the asker's
 * follow-up. Call it holding the factory lock, so asks count in turn.
 */
export async function check_turn_limit(
	client: Queryable,
	ask: {
		wave_id: string;
		factory_id: string;
		run_id: string;
		/** Members asked and reading. */
		turns: number;
	},
) {
	const used = await client.query<{
		count: number;
		turn_limit: number | null;
	}>(used_sql, [ask.wave_id, ask.factory_id, ask.run_id]);

	const limit =
		used.rows[0]!.turn_limit ?? factory_default_turn_limit;

	if (used.rows[0]!.count + ask.turns + 1 > limit)
		throw new Error(
			`This request has used its ${limit} turns, so no more members can be asked. Reply with what you have.`,
		);
}
