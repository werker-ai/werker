import { github_app_copy } from '#lib/messaging.js';
import { require_permission } from '#lib/server/auth/access.js';
import { audit } from '#lib/server/audit.js';
import { db } from '#lib/server/db.js';
import { take_github_app_state } from '#lib/server/github-app.js';
import {
	WERKER_SEAL_PUBLIC_KEY,
	WERKER_SECRET_KEY,
} from '$app/env/private';
import { error, redirect } from '@sveltejs/kit';
import {
	create_github_app_connection,
	read_seal_key,
} from '@werkerai/core';
import type { RequestHandler } from './$types';

/**
 * GitHub's return from registering the App: the code is exchanged for
 * the App and its private key, which is sealed and saved, and the
 * browser goes on to the App's install screen.
 */
export const GET: RequestHandler = async (event) => {
	const membership = require_permission(event, 'create:connection');
	const { url, cookies } = event;

	if (
		!take_github_app_state(
			cookies,
			url.searchParams.get('state'),
			url.protocol === 'https:',
		)
	)
		error(400, github_app_copy.state_mismatch);

	const code = url.searchParams.get('code');

	if (!code) error(400, github_app_copy.missing_code);

	let created: Awaited<
		ReturnType<typeof create_github_app_connection>
	>;

	try {
		created = await create_github_app_connection(
			db,
			membership.workspace_id,
			code,
			// Seals only: the web app cannot open a stored credential.
			read_seal_key(WERKER_SEAL_PUBLIC_KEY, WERKER_SECRET_KEY),
		);
	} catch (failure) {
		if (failure instanceof TypeError) error(400, failure.message);
		throw failure;
	}

	await audit(membership.workspace_id, {
		action: 'connection.saved',
		message: github_app_copy.connected(created.name),
		entities: [
			{
				type: 'connection',
				id: created.id,
				label: created.name,
				role: 'primary',
			},
		],
		data: { adapter: 'github', changed: false },
	});

	// GitHub's install screen.
	redirect(303, created.install_url, { external: true });
};
