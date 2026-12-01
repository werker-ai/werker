import {
	delete_factory as db_delete_factory,
	get_factory as db_get_factory,
	remove_factory_member as db_remove_factory_member,
	type Db,
} from '@werkerai/db';
import type { ChangeAuthor } from '@werkerai/domain';
import { removal_refusal } from '@werkerai/rules';
import { is_id } from '../ids.ts';
import { refuse_during_team_fit } from '../starters/changes.ts';

/**
 * Removes a member from a factory. Its row stays, so its messages and
 * turns still show under its name; it is left out of the team, the
 * board, routing, mentions, asks, reading along and new turns. Refused
 * for a lead (another member is made the lead first), when its team
 * would no longer stand (`removal_refusal`), and while the team has
 * work in progress, as an edit is. Records the factory's next version.
 * Undefined when there is no such factory.
 */
export async function remove_factory_member(
	db: Db,
	workspace_id: string,
	factory_id: string,
	agent_id: string,
	by?: ChangeAuthor,
) {
	if (!is_id(factory_id)) return undefined;

	if (!is_id(agent_id))
		throw new TypeError('That member is not in this factory.');

	const factory = await db_get_factory(db, workspace_id, factory_id);

	if (!factory) return undefined;

	await refuse_during_team_fit(db, workspace_id, factory_id);

	const refusal = removal_refusal(factory, agent_id);

	if (refusal) throw new TypeError(refusal);

	return db_remove_factory_member(
		db,
		workspace_id,
		factory_id,
		agent_id,
		by,
	);
}

/**
 * Deletes a factory for good, after the person confirmed it: its
 * teams, members and their own agents, rooms and messages go; its
 * runs, their usage and totals, its versions and audit events stay,
 * and its project stays with no factory. Refused while any of its
 * turns or a change to its team is queued, running or waiting.
 * Undefined when there is no such factory.
 */
export function delete_factory(
	db: Db,
	workspace_id: string,
	factory_id: string,
) {
	return is_id(factory_id)
		? db_delete_factory(db, workspace_id, factory_id)
		: Promise.resolve(undefined);
}
