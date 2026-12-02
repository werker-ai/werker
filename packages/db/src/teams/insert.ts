import {
	factory_default_team_name,
	type FactoryInput,
} from '@werkerai/domain';
import type { Queryable } from '../client/client.ts';

/**
 * Saves a new factory's teams in order and returns their IDs: those
 * given, or one called `factory_default_team_name`.
 */
export async function insert_teams(
	client: Queryable,
	workspace_id: string,
	factory_id: string,
	input: FactoryInput,
) {
	const teams = input.teams?.length
		? input.teams
		: [{ name: factory_default_team_name, purpose: '' }];

	const ids: string[] = [];

	for (const [position, team] of teams.entries()) {
		const { rows } = await client.query<{ id: string }>(
			`INSERT INTO factory_teams (workspace_id, factory_id, name, purpose, position)
			 VALUES ($1, $2, $3, $4, $5) RETURNING id`,
			[
				workspace_id,
				factory_id,
				team.name.trim(),
				team.purpose.trim(),
				position,
			],
		);

		ids.push(rows[0]!.id);
	}

	return ids;
}
