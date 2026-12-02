import type {
	ChangeAuthor,
	FactoryStarter,
	FactoryStarterContent,
} from '@werkerai/domain';
import type { Db } from '../client/client.ts';
import {
	record_baseline,
	record_version,
} from '../versions/record.ts';

const starter_entity = (id: string) =>
	({ type: 'factory_starter', id }) as const;

const columns = `id, name, description, teams, members, conversation_prompt,
	turn_limit, listen, is_default, updated_at::text`;

/** A workspace's starters, by name. */
export function list_factory_starters(
	db: Db,
	workspace_id: string,
): Promise<FactoryStarter[]> {
	return db.with_workspace(workspace_id, async (client) => {
		const { rows } = await client.query<FactoryStarter>(
			`SELECT ${columns} FROM factory_starters
			 ORDER BY lower(name), created_at, id`,
		);

		return rows;
	});
}

export function get_factory_starter(
	db: Db,
	workspace_id: string,
	starter_id: string,
): Promise<FactoryStarter | undefined> {
	return db.with_workspace(workspace_id, async (client) => {
		const { rows } = await client.query<FactoryStarter>(
			`SELECT ${columns} FROM factory_starters WHERE id = $1`,
			[starter_id],
		);

		return rows[0];
	});
}

/**
 * The workspace's default saved team: what a new factory starts with when
 * none is picked, and what a member added on the board starts as.
 * Every workspace has one, made with it (001_schema.sql
 * `create_default_starter`).
 */
export function get_default_starter(
	db: Db,
	workspace_id: string,
): Promise<FactoryStarter> {
	return db.with_workspace(workspace_id, async (client) => {
		const { rows } = await client.query<FactoryStarter>(
			`SELECT ${columns} FROM factory_starters WHERE is_default`,
		);

		if (!rows[0])
			throw new Error('The workspace has no default team.');

		return rows[0];
	});
}

/**
 * Saves a new starter, and records it as its version 1 with `by`.
 * With `factory_id`, a factory that has no starter yet is linked to
 * this one, so it can update it later.
 */
export function insert_factory_starter(
	db: Db,
	workspace_id: string,
	input: {
		name: string;
		description: string;
		content: FactoryStarterContent;
		factory_id?: string;
	},
	by?: ChangeAuthor,
) {
	return db.with_workspace(workspace_id, async (client) => {
		const { rows } = await client.query<{ id: string }>(
			`INSERT INTO factory_starters (workspace_id, name, description, members, conversation_prompt, turn_limit, listen, teams)
			 VALUES ($1, $2, $3, $4::jsonb, $5, $6, $7, $8::jsonb) RETURNING id`,
			[
				workspace_id,
				input.name,
				input.description,
				JSON.stringify(input.content.members),
				input.content.conversation_prompt,
				input.content.turn_limit,
				input.content.listen,
				JSON.stringify(input.content.teams),
			],
		);

		const id = rows[0]!.id;

		if (input.factory_id)
			await client.query(
				`UPDATE factories SET starter_id = $3
				 WHERE workspace_id = $1 AND id = $2 AND starter_id IS NULL`,
				[workspace_id, input.factory_id, id],
			);

		await record_version(
			client,
			workspace_id,
			starter_entity(id),
			by,
		);

		return id;
	});
}

/**
 * Replaces what a starter saves of a team, and records that as its
 * next version with `by`; its name and description stay. Factories
 * already created from it are not changed. With `if_updated_at`, only
 * a starter last written then is changed, so an edit made from what a
 * page showed does not overwrite a later one. False when nothing was
 * written.
 */
export function update_factory_starter_content(
	db: Db,
	workspace_id: string,
	starter_id: string,
	content: FactoryStarterContent,
	by?: ChangeAuthor,
	if_updated_at?: string,
) {
	return db.with_workspace(workspace_id, async (client) => {
		await record_baseline(
			client,
			workspace_id,
			starter_entity(starter_id),
		);

		const result = await client.query(
			`UPDATE factory_starters SET members = $3::jsonb, conversation_prompt = $4,
			 turn_limit = $5, listen = $6, teams = $8::jsonb, updated_at = clock_timestamp()
			 WHERE workspace_id = $1 AND id = $2
			 AND ($7::timestamptz IS NULL OR updated_at = $7::timestamptz)`,
			[
				workspace_id,
				starter_id,
				JSON.stringify(content.members),
				content.conversation_prompt,
				content.turn_limit,
				content.listen,
				if_updated_at ?? null,
				JSON.stringify(content.teams),
			],
		);

		if (result.rowCount !== 1) return false;

		await record_version(
			client,
			workspace_id,
			starter_entity(starter_id),
			by,
		);

		return true;
	});
}

/** Renames a starter and records its next version; false when there is none. */
export function rename_factory_starter(
	db: Db,
	workspace_id: string,
	starter_id: string,
	input: { name: string; description: string },
	by?: ChangeAuthor,
) {
	return db.with_workspace(workspace_id, async (client) => {
		await record_baseline(
			client,
			workspace_id,
			starter_entity(starter_id),
		);

		const result = await client.query(
			`UPDATE factory_starters SET name = $3, description = $4, updated_at = clock_timestamp()
			 WHERE workspace_id = $1 AND id = $2`,
			[workspace_id, starter_id, input.name, input.description],
		);

		if (result.rowCount !== 1) return false;

		await record_version(
			client,
			workspace_id,
			starter_entity(starter_id),
			by,
		);

		return true;
	});
}

/**
 * Deletes a starter and returns its name, or nothing when there was
 * none. Factories created from it keep their teams and lose the link.
 * The default team is refused: a workspace always has one.
 */
export function delete_factory_starter(
	db: Db,
	workspace_id: string,
	starter_id: string,
) {
	return db.with_workspace(workspace_id, async (client) => {
		const { rows } = await client.query<{ name: string }>(
			'DELETE FROM factory_starters WHERE workspace_id = $1 AND id = $2 AND NOT is_default RETURNING name',
			[workspace_id, starter_id],
		);

		if (!rows[0]) {
			const kept = await client.query(
				'SELECT 1 FROM factory_starters WHERE id = $1 AND is_default',
				[starter_id],
			);

			if (kept.rowCount)
				throw new TypeError(
					'The default team cannot be deleted: new factories and members start from it.',
				);
		}

		return rows[0]?.name;
	});
}
