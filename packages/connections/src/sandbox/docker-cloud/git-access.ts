import { createHash } from 'node:crypto';
import * as v from 'valibot';
import type { SandboxGrant } from '../types.ts';
import type { Request } from './api.ts';
import { failure, parsed } from './wire.ts';

// A run's GitHub token lives in a Docker secret of the `github` service.
// Docker's proxy adds it to the sandbox's requests to GitHub, and the
// sandbox sees only a placeholder (`GH_TOKEN=gho_sbxproxymanaged…`).
// Docker refuses a custom secret for github.com: "served by a managed
// integration". Checked against Docker's API on 2026-11-28: a private
// repository cloned, a new value reached a running sandbox within
// seconds, and two sandboxes' secrets stayed apart.

const stored_schema = v.object({
	name: v.pipe(v.string(), v.regex(/^secrets\/[^/]+$/)),
	etag: v.optional(v.string()),
});

const listed_schema = v.object({
	secrets: v.optional(v.array(stored_schema), []),
});

/** The secret a run's sandbox names, and the token it holds now. */
export type GitAccess = {
	name: string;
	/** A hash of the token last written, to skip writing it again. */
	written: string;
};

const hash = (token: string) =>
	createHash('sha256').update(token).digest('hex');

/** The secret's display name: the run's sandbox name. */
export const git_access_label = (sandbox: string) =>
	`${sandbox}-github`;

async function find(call: Request, sandbox: string) {
	const filter = encodeURIComponent(
		`display_name=${git_access_label(sandbox)}`,
	);

	const reply = await call('GET', `/v1/secrets?filter=${filter}`);

	if (reply.status !== 200)
		throw failure('GitHub secret list', reply);

	return parsed(listed_schema, reply.text)?.secrets[0] ?? null;
}

/** Writes a new token into the secret, unless it already holds it. */
export async function replace_git_access(
	call: Request,
	access: GitAccess,
	token: string,
): Promise<GitAccess> {
	const written = hash(token);

	if (access.written === written) return access;

	const current = await call('GET', `/v1/${access.name}`);
	const etag = parsed(stored_schema, current.text)?.etag;

	if (current.status !== 200 || !etag)
		throw failure('GitHub secret read', current);

	const reply = await call('PUT', `/v1/${access.name}`, {
		body: { serviceType: 'github', token: { value: token } },
		if_match: etag,
	});

	if (reply.status >= 300)
		throw failure('GitHub secret update', reply);

	return { ...access, written };
}

/**
 * The run's GitHub secret holding `token`: the one a restarted worker
 * left, with its value replaced, or a new one.
 */
export async function ensure_git_access(
	call: Request,
	sandbox: string,
	token: string,
): Promise<GitAccess> {
	const found = await find(call, sandbox);

	if (found)
		return replace_git_access(
			call,
			{ name: found.name, written: '' },
			token,
		);

	const reply = await call('POST', '/v1/secrets', {
		body: {
			displayName: git_access_label(sandbox),
			serviceType: 'github',
			token: { value: token },
		},
	});

	const made = parsed(stored_schema, reply.text);

	if (reply.status >= 300 || !made)
		throw failure('GitHub secret create', reply);

	return { name: made.name, written: hash(token) };
}

/** Deletes the run's GitHub secret; one already gone is fine. */
export async function remove_git_access(
	call: Request,
	sandbox: string,
) {
	const found = await find(call, sandbox);

	if (!found) return;

	const reply = await call('DELETE', `/v1/${found.name}`);

	if (reply.status >= 300 && reply.status !== 404)
		throw failure('GitHub secret delete', reply);
}

/**
 * The GitHub token a grant gives the sandbox: its one Git connection's
 * key. None for no Git connection, or for more than one, as a Docker
 * sandbox holds one GitHub token.
 */
export function github_token(
	grant: SandboxGrant | null,
): string | null {
	const git = Object.values(grant?.connections ?? {}).filter(
		(connection) => connection.git,
	);

	return git.length === 1 ? git[0]!.key : null;
}

/**
 * Written over the run's GitHub token when its grant no longer gives
 * one, so GitHub refuses the sandbox's requests. Not a real token.
 */
const withdrawn = `ghs_${'0'.repeat(36)}`;

/**
 * One sandbox's GitHub secret over its life: made before the sandbox
 * (Docker attaches secrets only when it creates one), its value
 * replaced on each grant refresh, deleted with the sandbox. A sandbox
 * made with no token gets none later.
 */
export function run_git_access(
	call: () => Request,
	sandbox: string,
	grant: SandboxGrant | null,
) {
	let token = github_token(grant);
	let access: GitAccess | undefined;
	// A run never given a token has no secret, so it makes no calls.
	const granted = token !== null;

	return {
		/** The secret's name for the sandbox create; none without a token. */
		async ensure() {
			if (token && !access)
				access = await ensure_git_access(call(), sandbox, token);

			return access?.name;
		},
		async refresh(next: SandboxGrant) {
			token = github_token(next);

			if (access)
				access = await replace_git_access(
					call(),
					access,
					token ?? withdrawn,
				);
		},
		async remove() {
			if (!granted && !access) return;

			await remove_git_access(call(), sandbox);
			access = undefined;
		},
	};
}
