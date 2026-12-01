import {
	convert_github_app_manifest,
	github_app_manifest,
} from '@werkerai/connections';
import {
	insert_connection,
	list_connection_summaries,
} from '@werkerai/db';
import type { ConnectionCheck } from '@werkerai/domain';
import { randomBytes } from 'node:crypto';
import type { Database } from './database.ts';
import {
	check_workspace_connection,
	sealed_secret,
} from './managed-connections.ts';

/** Werker's routes GitHub returns the browser to, under its origin. */
export const github_app_paths = {
	created: '/admin/github-app/created',
	installed: '/admin/github-app/installed',
} as const;

/**
 * What the browser posts to GitHub to register the App under the
 * signed-in GitHub account, with a `state` the caller keeps (in a
 * cookie) and compares when GitHub returns.
 */
export function start_github_app(input: {
	/** Werker's origin, such as `http://localhost:5173`. */
	origin: string;
	name: string;
	description: string;
}) {
	const state = randomBytes(24).toString('base64url');

	return {
		state,
		action: `https://github.com/settings/apps/new?state=${state}`,
		manifest: JSON.stringify(
			github_app_manifest({
				name: input.name,
				description: input.description,
				url: input.origin,
				redirect_url: `${input.origin}${github_app_paths.created}`,
				setup_url: `${input.origin}${github_app_paths.installed}`,
			}),
		),
	};
}

/**
 * Finishes registering the App: exchanges GitHub's code for the App
 * and its private key, which is sealed here, in the web app, at once.
 * The connection is saved unchecked, because it has no installation
 * yet. Returns the URL of GitHub's install screen, where the user
 * picks the repositories.
 */
export async function create_github_app_connection(
	db: Database,
	workspace_id: string,
	code: string,
	seal_key: Buffer,
): Promise<{ id: string; name: string; install_url: string }> {
	let created: Awaited<
		ReturnType<typeof convert_github_app_manifest>
	>;

	try {
		created = await convert_github_app_manifest(code);
	} catch (cause) {
		if (cause instanceof TypeError) throw cause;
		throw new TypeError(
			'GitHub did not hand over the new App. Its code lasts an hour; start again from Connections.',
		);
	}

	const id = await insert_connection(db, workspace_id, {
		adapter: 'github',
		name: created.name,
		config: { app: created.app },
		checked: false,
		secret: sealed_secret(seal_key, workspace_id, created.pem),
	});

	return {
		id,
		name: created.name,
		install_url: `https://github.com/apps/${created.app.slug}/installations/new`,
	};
}

/**
 * Checks each of the workspace's GitHub App connections through a worker,
 * after GitHub's install screen: the `installation_id` GitHub sends
 * back is not trusted, so each App looks up its own installation.
 */
export async function check_github_apps(
	db: Database,
	workspace_id: string,
): Promise<ConnectionCheck[]> {
	const apps = (
		await list_connection_summaries(db, workspace_id)
	).filter(
		(connection) =>
			connection.adapter === 'github' && connection.config.app,
	);

	return Promise.all(
		apps.map((connection) =>
			check_workspace_connection(db, workspace_id, connection.id),
		),
	);
}
