import type { ChangeAuthor } from '@werkerai/domain';
import { guard_factory_work } from '../factories/work-guard.ts';
import type { Db, Queryable } from '../client/client.ts';
import {
	record_baseline,
	record_factory_versions,
} from '../versions/record.ts';

/**
 * Removes members from a factory, keeping their rows (`removed_at`):
 * their messages and turns still name them. A removed member is in no
 * team and is left out of the team, its rooms' readers, asks and new
 * turns. The caller holds the factory's row lock and has checked the
 * team is not working.
 */
export async function remove_members(
	client: Queryable,
	factory_id: string,
	agent_ids: readonly string[],
) {
	if (!agent_ids.length) return;

	await client.query(
		`UPDATE factory_members
		 SET removed_at = clock_timestamp(), role = 'member', team_id = NULL
		 WHERE factory_id = $1 AND agent_id = ANY($2::uuid[])
		 AND removed_at IS NULL`,
		[factory_id, [...agent_ids]],
	);
}

/** Throws when a one-team factory is left with no member besides its lead. */
async function check_team_left(
	client: Queryable,
	factory_id: string,
) {
	const { rows } = await client.query<{ empty: boolean }>(
		`SELECT (SELECT count(*) FROM factory_teams WHERE factory_id = $1) = 1
		        AND NOT EXISTS (SELECT 1 FROM factory_members
		                        WHERE factory_id = $1 AND removed_at IS NULL
		                        AND role <> 'lead') AS empty`,
		[factory_id],
	);

	if (rows[0]?.empty)
		throw new TypeError(
			'The team needs at least one member besides the lead.',
		);
}

/**
 * Removes one member from a factory in one transaction and records the
 * factory's next version. Only a member is removed: a lead is made a
 * member first. Refused while the team has work in progress, as an
 * edit is. Undefined when there is no such factory.
 */
export function remove_factory_member(
	db: Db,
	workspace_id: string,
	factory_id: string,
	agent_id: string,
	by?: ChangeAuthor,
) {
	return db.with_workspace(workspace_id, async (client) => {
		const factory = await client.query<{ name: string }>(
			'SELECT name FROM factories WHERE id = $1 FOR UPDATE',
			[factory_id],
		);

		const factory_name = factory.rows[0]?.name;

		if (factory_name === undefined) return undefined;

		await guard_factory_work(client, factory_id);

		const member = await client.query<{ name: string; role: string }>(
			`SELECT a.name, m.role FROM factory_members m
			 JOIN agents a ON a.id = m.agent_id
			 WHERE m.factory_id = $1 AND m.agent_id = $2 AND m.removed_at IS NULL`,
			[factory_id, agent_id],
		);

		const found = member.rows[0];

		if (!found)
			throw new TypeError('That member is not in this factory.');

		if (found.role !== 'member')
			throw new TypeError(
				`${found.name} leads. Make another member the lead first.`,
			);

		await record_baseline(client, workspace_id, {
			type: 'factory',
			id: factory_id,
		});
		await remove_members(client, factory_id, [agent_id]);
		await check_team_left(client, factory_id);
		await record_factory_versions(
			client,
			workspace_id,
			factory_id,
			by,
		);

		return { factory_name, member_name: found.name };
	});
}
