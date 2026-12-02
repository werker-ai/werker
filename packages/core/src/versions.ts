import {
	get_definition_version,
	list_definition_versions,
	list_members_to_restore,
	replace_workflow,
	restore_agent,
	restore_factory,
	restore_starter,
	type Db,
} from '@werkerai/db';
import {
	versioned_types,
	type ChangeAuthor,
	type DefinitionVersion,
	type HistoryEntry,
	type SnapshotOf,
	type VersionedEntity,
	type VersionedType,
} from '@werkerai/domain';
import { diff_versions } from '@werkerai/rules';
import { run_model_connection } from './connections/connections.ts';
import { is_id } from './ids.ts';

/** Versions shown in a history; older ones stay stored. */
const history_limit = 100;

/** A definition named by a URL or form, when its type and ID are ones we keep. */
function checked_entity(entity: {
	type: string;
	id: string;
}): VersionedEntity | undefined {
	const type = versioned_types.find((known) => known === entity.type);

	if (!type) return undefined;

	return is_id(entity.id) ? { type, id: entity.id } : undefined;
}

/**
 * A definition's versions, newest first, each with what it changed
 * from the version before it. The newest is the definition as it is
 * now. Empty for a definition with no versions or of no known kind.
 */
export async function list_history(
	db: Db,
	workspace_id: string,
	about: { type: string; id: string },
): Promise<HistoryEntry[]> {
	const entity = checked_entity(about);

	if (!entity) return [];

	// One more than shown, to compare the oldest shown with.
	const { versions, agent_names } = await list_definition_versions(
		db,
		workspace_id,
		entity,
		history_limit + 1,
	);

	return versions
		.slice(0, history_limit)
		.map(({ snapshot, ...version }, index) => {
			const earlier = versions[index + 1];

			return {
				...version,
				current: index === 0,
				changes: earlier
					? diff_versions(earlier.snapshot, snapshot, agent_names)
					: [],
			};
		});
}

type SnapshotIn<Type extends VersionedType> = {
	snapshot: SnapshotOf[Type];
};

/** A version narrowed to its kind: the row's type says what its snapshot is. */
const is_version = <Type extends VersionedType>(
	version: DefinitionVersion,
	type: Type,
): version is DefinitionVersion & SnapshotIn<Type> =>
	version.entity_type === type;

/** Sets a workflow back; a step whose agent is gone stops it. */
async function restore_workflow(
	db: Db,
	workspace_id: string,
	workflow_id: string,
	snapshot: SnapshotOf['workflow'],
	by: ChangeAuthor,
) {
	const saved = await replace_workflow(
		db,
		workspace_id,
		workflow_id,
		snapshot,
		by,
	);

	if (saved.status === 'unknown_agents')
		throw new TypeError(
			saved.steps
				.map(
					(index) =>
						`Step ${index + 1} uses an agent that no longer exists.`,
				)
				.join(' '),
		);

	return saved.status === 'saved'
		? { name: snapshot.name }
		: undefined;
}

/**
 * Why a definition linked to a restored one has a new version: its
 * member or its team was set back, it was not itself restored.
 */
export const linked_restore_reason = (
	restored: 'Member' | 'Team',
	name: string,
	version: number,
) => `${restored} ${name} restored to its version ${version}`;

/**
 * Sets a factory back. Only the members it would change must have a
 * model still offered: one that is as it was, or has left the team,
 * keeps whatever model it has.
 */
async function restore_team(
	db: Db,
	workspace_id: string,
	about: { id: string; version: number },
	snapshot: SnapshotOf['factory'],
	by: ChangeAuthor,
) {
	for (const member of await list_members_to_restore(
		db,
		workspace_id,
		about.id,
		snapshot,
	))
		await run_model_connection(db, workspace_id, member.model_id);

	return restore_factory(
		db,
		workspace_id,
		about.id,
		snapshot,
		by,
		linked_restore_reason('Team', snapshot.name, about.version),
	);
}

/**
 * Sets a definition back to one of its versions, which is recorded as
 * a new version with the reason "Restored version N". A factory an
 * agent is a member of, and a factory's member agents, change with it
 * and get a version whose reason names what was restored
 * (`linked_restore_reason`). The same rules as an edit apply: the
 * model of a member the restore changes must still be offered, a
 * member cannot change while its team is working, and a workflow
 * step's agent must still exist; each is thrown as a TypeError.
 * Returns the restored name, or undefined when the definition or
 * version is not in the workspace.
 */
export async function restore_version(
	db: Db,
	workspace_id: string,
	about: { type: string; id: string; version: number },
	author: ChangeAuthor,
): Promise<{ name: string } | undefined> {
	const entity = checked_entity(about);

	if (
		!entity ||
		!Number.isInteger(about.version) ||
		about.version < 1
	)
		return undefined;

	const version = await get_definition_version(
		db,
		workspace_id,
		entity,
		about.version,
	);

	if (!version) return undefined;

	const by = {
		...author,
		reason: `Restored version ${about.version}`,
	};

	if (is_version(version, 'agent')) {
		if (version.snapshot.member)
			await run_model_connection(
				db,
				workspace_id,
				version.snapshot.member.model_id,
			);

		return restore_agent(
			db,
			workspace_id,
			entity.id,
			version.snapshot,
			by,
			linked_restore_reason(
				'Member',
				version.snapshot.name,
				about.version,
			),
		);
	}

	if (is_version(version, 'workflow'))
		return restore_workflow(
			db,
			workspace_id,
			entity.id,
			version.snapshot,
			by,
		);

	if (is_version(version, 'factory'))
		return restore_team(
			db,
			workspace_id,
			{ id: entity.id, version: about.version },
			version.snapshot,
			by,
		);

	// A starter's models and tools are resolved when a factory is made from it.
	if (is_version(version, 'factory_starter'))
		return restore_starter(
			db,
			workspace_id,
			entity.id,
			version.snapshot,
			by,
		);

	return undefined;
}
