import { require_permission } from '#lib/server/auth/access.js';
import { db } from '#lib/server/db.js';
import { redirect } from '@sveltejs/kit';
import { check_github_apps } from '@werkerai/core';
import type { RequestHandler } from './$types';

/**
 * GitHub's return after the App is installed or its repositories
 * change. The `installation_id` GitHub adds is ignored: a worker checks
 * each App against GitHub itself, and Connections shows the result.
 */
export const GET: RequestHandler = async (event) => {
	const membership = require_permission(event, 'update:connection');

	await check_github_apps(db, membership.workspace_id);

	redirect(303, '/admin?tab=connections');
};
