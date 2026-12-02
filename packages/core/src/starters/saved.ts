import {
	delete_factory_starter as db_delete_factory_starter,
	get_factory as db_get_factory,
	rename_factory_starter as db_rename_factory_starter,
	get_factory_starter,
	insert_factory_starter,
	list_factory_starters,
	update_factory_starter_content,
	type Db,
} from '@werkerai/db';
import type {
	ChangeAuthor,
	Factory,
	FactoryInput,
	WorkspaceModels,
} from '@werkerai/domain';
import {
	factory_text_limits,
	resolve_starter_members,
	starter_content,
	starter_problems,
	starter_purpose,
	starter_teams,
} from '@werkerai/rules';
import {
	list_workspace_tools,
	usable_run_model,
} from '../connections/connections.ts';
import { is_id } from '../ids.ts';

/** Who made a starter change, with why; Werker's own when nobody is named. */
export const with_reason = (
	by: ChangeAuthor | undefined,
	reason: string,
): ChangeAuthor => ({
	...by,
	source: by?.source ?? 'system',
	reason,
});

/** The tools a factory member can be allowed, of those a workspace has. */
const member_tools: readonly string[] = ['shell', 'classify'];

/**
 * What a starter's members may be given in a workspace now: the IDs of
 * the models a run can use, in offered order, and the member tools the
 * workspace's setup has.
 */
export async function starter_offer(
	db: Db,
	workspace_id: string,
	get_models: () => Promise<WorkspaceModels>,
) {
	const [{ models }, { tools }] = await Promise.all([
		get_models(),
		list_workspace_tools(db, workspace_id),
	]);

	return {
		models: models.filter(usable_run_model).map((model) => model.id),
		tools: tools.filter((tool) => member_tools.includes(tool)),
	};
}

/** The saved teams new factories can be created from, by name. */
export function get_factory_starters(db: Db, workspace_id: string) {
	return list_factory_starters(db, workspace_id);
}

/**
 * A starter's teams and members as a new factory is given them now,
 * each member's team as an index into the teams: models the workspace
 * no longer offers fall back to the first it does, and tools it does
 * not have are dropped.
 */
export async function starter_team(
	db: Db,
	workspace_id: string,
	starter_id: string,
	get_models: () => Promise<WorkspaceModels>,
	model_id?: string,
): Promise<
	Pick<FactoryInput, 'members' | 'settings' | 'starter_id' | 'teams'>
> {
	const starter = is_id(starter_id)
		? await get_factory_starter(db, workspace_id, starter_id)
		: undefined;

	if (!starter) throw new TypeError('No such starter.');

	const offer = await starter_offer(db, workspace_id, get_models);
	const teams = starter_teams(starter);

	return {
		teams,
		members: resolve_starter_members(
			starter.members,
			{ ...offer, model_id: model_id?.trim() ?? '' },
			teams,
		),
		settings: {
			conversation_prompt: starter.conversation_prompt,
			turn_limit: starter.turn_limit,
			listen: starter.listen,
		},
		starter_id: starter.id,
	};
}

/** The content a factory would save, or an error when it cannot. */
function saved_content(factory: Factory) {
	const content = starter_content(factory);
	const [problem] = starter_problems(content.members, content.teams);

	if (problem) throw new TypeError(problem);

	return content;
}

/**
 * Saves a factory as it is now as a new starter, named after the
 * factory unless a name is given. A factory without a starter is
 * linked to the new one. Nothing when there is no such factory.
 */
export async function save_factory_as_starter(
	db: Db,
	workspace_id: string,
	factory_id: string,
	input: { name?: string; description?: string } = {},
	by?: ChangeAuthor,
) {
	const factory = is_id(factory_id)
		? await db_get_factory(db, workspace_id, factory_id)
		: undefined;

	if (!factory) return undefined;

	const name = input.name?.trim() || factory.name;

	const id = await insert_factory_starter(
		db,
		workspace_id,
		{
			name,
			description: (
				input.description ?? starter_purpose(factory.description)
			).trim(),
			content: saved_content(factory),
			factory_id,
		},
		with_reason(by, `Saved from factory ${factory.name}`),
	);

	return { id, name };
}

/**
 * Writes a factory as it is now back to the starter it came from, so
 * factories created afterwards start with its improvements. Existing
 * factories are not changed. Nothing when there is no such factory.
 */
export async function update_starter_from_factory(
	db: Db,
	workspace_id: string,
	factory_id: string,
	by?: ChangeAuthor,
) {
	const factory = is_id(factory_id)
		? await db_get_factory(db, workspace_id, factory_id)
		: undefined;

	if (!factory) return undefined;

	if (!factory.starter)
		throw new TypeError('This factory has no starter to update.');

	const updated = await update_factory_starter_content(
		db,
		workspace_id,
		factory.starter.id,
		saved_content(factory),
		with_reason(by, `Copied from ${factory.name}`),
	);

	return updated ? factory.starter : undefined;
}

/** Changes a starter's name and description; false when there is none. */
export async function rename_factory_starter(
	db: Db,
	workspace_id: string,
	starter_id: string,
	input: { name: string; description: string },
	by?: ChangeAuthor,
) {
	const name = input.name.trim();

	if (!name) throw new TypeError('A starter needs a name.');

	if (
		name.length > factory_text_limits.name ||
		input.description.length > factory_text_limits.description
	)
		throw new TypeError('The name or description is too long.');

	return is_id(starter_id)
		? db_rename_factory_starter(
				db,
				workspace_id,
				starter_id,
				{ name, description: input.description.trim() },
				with_reason(by, 'Renamed'),
			)
		: false;
}

/** Deletes a starter and returns its name; nothing when there is none. */
export function delete_factory_starter(
	db: Db,
	workspace_id: string,
	starter_id: string,
) {
	return is_id(starter_id)
		? db_delete_factory_starter(db, workspace_id, starter_id)
		: Promise.resolve(undefined);
}
