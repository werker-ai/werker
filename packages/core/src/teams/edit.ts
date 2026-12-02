import {
	get_factory as db_get_factory,
	update_factory_teams,
	type Db,
} from '@werkerai/db';
import type { ChangeAuthor } from '@werkerai/domain';
import { run_model_connection } from '../connections/connections.ts';
import { with_reason } from '../starters/saved.ts';
import { is_id } from '../ids.ts';
import { refuse_during_team_fit } from '../starters/changes.ts';
import {
	factory_teams_problems,
	settle_factory_teams,
	type FactoryTeamsInput,
} from './plan.ts';

/**
 * Saves a factory's teams and who is in them, as the Teams page made
 * them: teams created (`id` null), renamed, reordered or removed (those
 * not listed; their rooms become rooms of the leads), each member's
 * role and team set, and new members (`agent_id` null) created with
 * their own agents and a model the workspace can run. Every member of the
 * factory must be listed: none is removed. Checked with
 * `factory_teams_problems` (which includes `team_plan_problems`); the
 * first problem is thrown. Refused while the team is fitted to its
 * brief or a member is working, as a member edit is. Records the
 * factory's next version with `input.reason`. Undefined when there is
 * no such factory.
 */
export async function edit_factory_teams(
	db: Db,
	workspace_id: string,
	factory_id: string,
	input: FactoryTeamsInput,
	by?: ChangeAuthor,
) {
	if (!is_id(factory_id)) return undefined;

	if (input.teams.some((team) => team.id !== null && !is_id(team.id)))
		throw new TypeError(
			'A team in this edit is not one of the factory’s.',
		);

	if (
		input.members.some(
			(member) => member.agent_id !== null && !is_id(member.agent_id),
		)
	)
		throw new TypeError(
			'A member in this edit is not one of the factory’s.',
		);

	const factory = await db_get_factory(db, workspace_id, factory_id);

	if (!factory) return undefined;

	await refuse_during_team_fit(db, workspace_id, factory_id);

	const [problem] = factory_teams_problems(factory, input);

	if (problem) throw new TypeError(problem);

	const edit = settle_factory_teams(input);

	const models = new Set(
		edit.members.flatMap((member) =>
			member.agent_id === null ? [member.model_id] : [],
		),
	);

	for (const model_id of models)
		await run_model_connection(db, workspace_id, model_id);

	const saved = await update_factory_teams(
		db,
		workspace_id,
		factory_id,
		edit,
		with_reason(
			by,
			input.reason.trim().slice(0, 200) || 'Edited the teams',
		),
	);

	return saved ? { name: factory.name } : undefined;
}
