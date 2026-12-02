import { github_app_copy } from '#lib/messaging.js';
import { require_permission } from '#lib/server/auth/access.js';
import { keep_github_app_state } from '#lib/server/github-app.js';
import { json } from '@sveltejs/kit';
import { start_github_app } from '@werkerai/core';
import type { RequestHandler } from './$types';

/**
 * Where to post the App's manifest on GitHub, and the manifest. The
 * `state` it carries is kept in a cookie for when GitHub returns.
 */
export const POST: RequestHandler = (event) => {
	const membership = require_permission(event, 'create:connection', {
		redirect_to_sign_in: false,
	});

	const { url, cookies } = event;

	const start = start_github_app({
		origin: url.origin,
		name: github_app_copy.app_name(membership.workspace_name),
		description: github_app_copy.app_description(
			url.host,
			new Date().toISOString().slice(0, 10),
		),
	});

	keep_github_app_state(
		cookies,
		start.state,
		url.protocol === 'https:',
	);

	return json({ action: start.action, manifest: start.manifest });
};
