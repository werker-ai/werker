import type { CreationOutcome } from '@werkerai/domain';
import type { Db, Queryable } from './client/client.ts';
import { guard_factory_retirement } from './factories/delete.ts';
import { active_statuses } from './statuses.ts';

const tables = {
	agent: 'agents',
	workflow: 'workflows',
	factory: 'factories',
} as const;

export function archived_definitions(
	db: Db,
	workspace_id: string,
	kind: CreationOutcome,
) {
	return db.with_workspace(
		workspace_id,
		async (client) =>
			(
				await client.query<{ id: string; name: string }>(
					`SELECT id, name FROM ${tables[kind]} WHERE archived_at IS NOT NULL ORDER BY archived_at DESC, id`,
				)
			).rows,
	);
}

async function guard_definition(
	client: Queryable,
	kind: CreationOutcome,
	id: string,
	deleting: boolean,
) {
	if (kind === 'factory') return guard_factory_retirement(client, id);

	const working = await client.query(
		`SELECT 1 FROM runs WHERE ${kind}_id = $1 AND status IN ${active_statuses} LIMIT 1`,
		[id],
	);

	if (working.rowCount)
		throw new TypeError(
			'This item has work in progress. Stop it or let it finish first.',
		);

	if (kind !== 'agent') return;

	const member = await client.query(
		'SELECT 1 FROM factory_members WHERE agent_id = $1 LIMIT 1',
		[id],
	);

	if (member.rowCount)
		throw new TypeError(
			'This agent belongs to a factory. Manage it from the factory.',
		);

	if (!deleting) return;

	const used = await client.query(
		'SELECT 1 FROM workflow_steps WHERE agent_id = $1 LIMIT 1',
		[id],
	);

	if (used.rowCount)
		throw new TypeError(
			'A saved workflow uses this agent. Remove it from that workflow before deleting it.',
		);
}

/** Keeps runs, projects, usage and totals. Foreign keys remove a deleted definition's schedule. */
export function change_definition(
	db: Db,
	workspace_id: string,
	kind: CreationOutcome,
	id: string,
	action: 'archive' | 'restore' | 'delete',
) {
	if (kind === 'factory' && action === 'delete')
		throw new TypeError(
			'Use factory deletion for its team and rooms.',
		);

	return db.with_workspace(workspace_id, async (client) => {
		const table = tables[kind];

		const { rows } = await client.query<{
			name: string;
			archived: boolean;
		}>(
			`SELECT name, archived_at IS NOT NULL AS archived FROM ${table} WHERE id = $1 FOR UPDATE`,
			[id],
		);

		const item = rows[0];

		if (
			!item ||
			(action !== 'delete' &&
				item.archived !== (action === 'restore'))
		)
			return undefined;

		if (action !== 'restore')
			await guard_definition(client, kind, id, action === 'delete');

		if (action === 'archive' && kind !== 'factory') {
			await client.query(
				`UPDATE schedules SET enabled = false WHERE ${kind}_id = $1 AND enabled`,
				[id],
			);
		}

		await client.query(
			action === 'delete'
				? `DELETE FROM ${table} WHERE id = $1`
				: `UPDATE ${table} SET archived_at = ${action === 'archive' ? 'now()' : 'NULL'} WHERE id = $1`,
			[id],
		);

		return { name: item.name };
	});
}
