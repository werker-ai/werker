import { audit } from '#lib/server/audit.js';
import {
	checked,
	found,
	membership_for,
} from '#lib/server/auth/guards.js';
import { db } from '#lib/server/db.js';
import { command, query } from '$app/server';
import {
	archived_definitions,
	change_definition,
} from '@werkerai/core';
import * as v from 'valibot';

const kinds = v.picklist(['agent', 'workflow', 'factory']);

export const get_archived = query(kinds, (kind) => {
	const membership = membership_for(
		kind === 'workflow' ? 'view:workflow' : 'view:agent',
	);

	return archived_definitions(db, membership.workspace_id, kind);
});

export const change_saved = command(
	v.object({
		kind: kinds,
		id: v.pipe(v.string(), v.uuid()),
		action: v.picklist(['archive', 'restore', 'delete']),
	}),
	async ({ kind, id, action }) => {
		const resource = kind === 'workflow' ? 'workflow' : 'agent';

		const membership = membership_for(
			`${action === 'delete' ? 'delete' : 'update'}:${resource}`,
		);

		const item = found(
			await checked(() =>
				change_definition(
					db,
					membership.workspace_id,
					kind,
					id,
					action,
				),
			),
		);

		const verb = {
			archive: 'archived',
			restore: 'restored',
			delete: 'deleted',
		} as const;

		await audit(membership.workspace_id, {
			action: `${kind}.${verb[action]}`,
			message: `${item.name} ${verb[action]}.`,
			entities: [
				{ type: kind, id, label: item.name, role: 'primary' },
			],
			data: { name: item.name },
		});
	},
);
