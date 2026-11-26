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
	Factory,
	FactoryInput,
	TenantModels,
} from '@werkerai/domain';
import {
	resolve_starter_members,
	starter_content,
	starter_problems,
} from '@werkerai/rules';
import {
	list_tenant_tools,
	usable_run_model,
} from './connections.ts';
import { is_id } from './ids.ts';

/** The tools a factory member can be allowed, of those a tenant has. */
const member_tools: readonly string[] = ['shell', 'classify'];

/** The saved teams new factories can be created from, by name. */
export function get_factory_starters(db: Db, tenant_id: string) {
	return list_factory_starters(db, tenant_id);
}

/**
 * A starter's team as a new factory is given it now: models the tenant
 * no longer offers fall back to the first it does, and tools it does
 * not have are dropped.
 */
export async function starter_team(
	db: Db,
	tenant_id: string,
	starter_id: string,
	get_models: () => Promise<TenantModels>,
	model_id?: string,
): Promise<
	Pick<FactoryInput, 'members' | 'settings' | 'starter_id'>
> {
	const starter = is_id(starter_id)
		? await get_factory_starter(db, tenant_id, starter_id)
		: undefined;

	if (!starter) throw new TypeError('No such starter.');

	const [{ models }, { tools }] = await Promise.all([
		get_models(),
		list_tenant_tools(db, tenant_id),
	]);

	return {
		members: resolve_starter_members(starter.members, {
			models: models
				.filter(usable_run_model)
				.map((model) => model.id),
			tools: tools.filter((tool) => member_tools.includes(tool)),
			model_id: model_id?.trim() ?? '',
		}),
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
	const [problem] = starter_problems(content.members);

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
	tenant_id: string,
	factory_id: string,
	input: { name?: string; description?: string } = {},
) {
	const factory = is_id(factory_id)
		? await db_get_factory(db, tenant_id, factory_id)
		: undefined;

	if (!factory) return undefined;

	const name = input.name?.trim() || factory.name;

	const id = await insert_factory_starter(db, tenant_id, {
		name,
		description: (input.description ?? factory.description).trim(),
		content: saved_content(factory),
		factory_id,
	});

	return { id, name };
}

/**
 * Writes a factory as it is now back to the starter it came from, so
 * factories created afterwards start with its improvements. Existing
 * factories are not changed. Nothing when there is no such factory.
 */
export async function update_starter_from_factory(
	db: Db,
	tenant_id: string,
	factory_id: string,
) {
	const factory = is_id(factory_id)
		? await db_get_factory(db, tenant_id, factory_id)
		: undefined;

	if (!factory) return undefined;

	if (!factory.starter)
		throw new TypeError('This factory has no starter to update.');

	const updated = await update_factory_starter_content(
		db,
		tenant_id,
		factory.starter.id,
		saved_content(factory),
	);

	return updated ? factory.starter : undefined;
}

/** Changes a starter's name and description; false when there is none. */
export async function rename_factory_starter(
	db: Db,
	tenant_id: string,
	starter_id: string,
	input: { name: string; description: string },
) {
	const name = input.name.trim();

	if (!name) throw new TypeError('A starter needs a name.');

	if (name.length > 200 || input.description.length > 2000)
		throw new TypeError('The name or description is too long.');

	return is_id(starter_id)
		? db_rename_factory_starter(db, tenant_id, starter_id, {
				name,
				description: input.description.trim(),
			})
		: false;
}

/** Deletes a starter and returns its name; nothing when there is none. */
export function delete_factory_starter(
	db: Db,
	tenant_id: string,
	starter_id: string,
) {
	return is_id(starter_id)
		? db_delete_factory_starter(db, tenant_id, starter_id)
		: Promise.resolve(undefined);
}
