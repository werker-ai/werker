import { createHash } from 'node:crypto';
import type { Db } from '../client/client.ts';

/**
 * The ID of the factory a run creates when creation decides the work
 * is a team's (define_factory). It is worked out from the run's ID, so
 * a replayed run saves the same factory, and the run's pages find the
 * factory without a column for it.
 */
export function run_factory_id(run_id: string): string {
	const hex = createHash('sha256')
		.update(`werker.factory-of-run:${run_id}`)
		.digest('hex');

	// The shape of a random (version 4) UUID.
	const variant = ((parseInt(hex[16]!, 16) & 0x3) | 0x8).toString(16);

	return [
		hex.slice(0, 8),
		hex.slice(8, 12),
		`4${hex.slice(13, 16)}`,
		`${variant}${hex.slice(17, 20)}`,
		hex.slice(20, 32),
	].join('-');
}

/** The factory a run created, as its workspace sees it; null when it made none. */
export function get_run_factory(
	db: Db,
	workspace_id: string,
	run_id: string,
): Promise<{ id: string; name: string } | null> {
	return db.with_workspace(workspace_id, async (client) => {
		const { rows } = await client.query<{ id: string; name: string }>(
			'SELECT id, name FROM factories WHERE id = $1',
			[run_factory_id(run_id)],
		);

		return rows[0] ?? null;
	});
}
