/**
 * The counts the sidebar shows beside Admin's sections: what the
 * section holds, and how many of those need someone to look.
 */

import { connection_status } from '#lib/components/admin/connections/rows.js';
import { usable } from '#lib/components/admin/models/allowance.js';
import type { AdminSlug } from '#lib/components/shell/nav-items.js';
import { connection_copy } from '#lib/messaging.js';
import type {
	ConnectionSummary,
	WorkspaceModel,
} from '@werkerai/domain';

export type AdminBadge = {
	readonly count: number;
	readonly attention: number;
};

/**
 * Badges by section slug. A section whose data has not arrived has
 * none, rather than a count of zero.
 */
export function admin_badges(data: {
	readonly members?: { readonly members: readonly unknown[] };
	readonly connections?: readonly Pick<
		ConnectionSummary,
		'check_error' | 'checked_at'
	>[];
	readonly models?: { readonly models: readonly WorkspaceModel[] };
}): Readonly<Partial<Record<AdminSlug, AdminBadge>>> {
	const { members, connections, models } = data;

	return {
		members: members && {
			count: members.members.length,
			attention: 0,
		},
		connections: connections && {
			count: connections.length,
			attention: connections.filter(
				(connection) =>
					connection_status(connection) === connection_copy.failed,
			).length,
		},
		models: models && {
			count: models.models.filter(usable).length,
			attention: 0,
		},
	};
}
