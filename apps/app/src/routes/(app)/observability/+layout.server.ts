import { require_permission } from '#lib/server/auth/access.js';
import { has_permission } from '@werkerai/core';
import type { LayoutServerLoad } from './$types';

/** The workspace's run traces and costs: for those who may see runs. */
export const load: LayoutServerLoad = (event) => {
	const membership = require_permission(event, 'view:run');

	return {
		// Score definitions are workspace settings: changing one, and
		// scoring past runs, is for those who may configure them.
		can_edit_scores: has_permission(membership, 'configure:settings'),
	};
};
