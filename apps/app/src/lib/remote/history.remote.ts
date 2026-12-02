import { get_factory } from '#lib/remote/factories.remote.js';
import {
	get_factory_starters,
	get_starter_overview,
	get_starter_overviews,
} from '#lib/remote/factory-starters.remote.js';
import { audit } from '#lib/server/audit.js';
import { author } from '#lib/server/author.js';
import { db } from '#lib/server/db.js';
import {
	checked,
	found,
	membership_for,
} from '#lib/server/auth/guards.js';
import {
	get_agent,
	get_workflow,
} from '#lib/remote/workflows.remote.js';
import { command, query } from '$app/server';
import {
	restore_version as core_restore_version,
	list_history,
} from '@werkerai/core';
import {
	versioned_types,
	type AuditAction,
	type AuditEntityType,
	type Permission,
	type VersionedType,
} from '@werkerai/domain';
import * as v from 'valibot';

const entity = {
	type: v.picklist(versioned_types),
	id: v.pipe(v.string(), v.minLength(1)),
};

/**
 * What each kind of definition needs to be read and changed, and how
 * a restore is recorded. Factories and starters follow
 * agents, as their other remote functions do.
 */
const kinds: Record<
	VersionedType,
	{
		view: Permission;
		update: Permission;
		action: AuditAction;
		audited: AuditEntityType | null;
		label: string;
	}
> = {
	agent: {
		view: 'view:agent',
		update: 'update:agent',
		action: 'agent.saved',
		audited: 'agent',
		label: 'agent',
	},
	workflow: {
		view: 'view:workflow',
		update: 'update:workflow',
		action: 'workflow.saved',
		audited: 'workflow',
		label: 'workflow',
	},
	factory: {
		view: 'view:agent',
		update: 'update:agent',
		action: 'factory.saved',
		audited: 'factory',
		label: 'factory',
	},
	factory_starter: {
		view: 'view:agent',
		update: 'update:agent',
		action: 'factory.starter_updated',
		audited: null,
		label: 'starter',
	},
};

/** A definition's versions, newest first, each with what it changed. */
export const get_history = query(v.object(entity), (about) => {
	const membership = membership_for(kinds[about.type].view);

	return list_history(db, membership.workspace_id, about);
});

/** Reads the restored definition again wherever a page shows it. */
function refresh_definition(type: VersionedType, id: string) {
	if (type === 'agent') return get_agent(id).refresh();

	if (type === 'workflow') return get_workflow(id).refresh();

	if (type === 'factory') return get_factory(id).refresh();

	return Promise.all([
		get_factory_starters().refresh(),
		get_starter_overviews().refresh(),
		get_starter_overview(id).refresh(),
	]);
}

/** Sets a definition back to one of its versions, as a new version. */
export const restore_version = command(
	v.object({
		...entity,
		version: v.pipe(v.number(), v.integer(), v.minValue(1)),
	}),
	async ({ type, id, version }) => {
		const kind = kinds[type];
		const membership = membership_for(kind.update);

		const restored = found(
			await checked(() =>
				core_restore_version(
					db,
					membership.workspace_id,
					{ type, id, version },
					author(),
				),
			),
		);

		await audit(membership.workspace_id, {
			action: kind.action,
			message: `Restored ${kind.label} ${restored.name} to version ${version}.`,
			entities: kind.audited
				? [
						{
							type: kind.audited,
							id,
							label: restored.name,
							role: 'primary',
						},
					]
				: [],
			data: { created: false, restored_version: version },
		});
		await Promise.all([
			get_history({ type, id }).refresh(),
			refresh_definition(type, id),
		]);
	},
);
