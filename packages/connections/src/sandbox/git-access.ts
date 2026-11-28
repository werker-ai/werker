import { createHash } from 'node:crypto';
import type { SandboxGrant } from './types.ts';

// On a hosted sandbox whose provider adds credentials itself
// (`SandboxAdapter.provider_git`), the run's GitHub App token lives in
// the provider's own secret store. The provider's proxy adds it to the
// sandbox's requests to GitHub, and the sandbox sees only a placeholder
// in GH_TOKEN. Checked on 2026-11-28 on Docker Cloud Sandboxes and
// Daytona: a private repository cloned with
// `https://x-access-token:$GH_TOKEN@github.com/<repo>.git`, and a new
// value reached a running sandbox (Docker within seconds, Daytona
// within 30 seconds).

/** A provider's stored secret: its ID, and the name a sandbox mounts. */
export type GitAccessRef = { id: string; name: string };

/** What a provider does with a run's GitHub token. */
export type GitAccessStore = {
	find(label: string): Promise<GitAccessRef | null>;
	create(label: string, token: string): Promise<GitAccessRef>;
	replace(ref: GitAccessRef, token: string): Promise<void>;
	/** Deletes it; one already gone is fine. */
	remove(ref: GitAccessRef): Promise<void>;
};

/** The secret's name at the provider: the run's sandbox name. */
export const git_access_label = (sandbox: string) =>
	`${sandbox}-github`;

/**
 * The GitHub token a grant gives the sandbox: its one Git connection's
 * key. None for no Git connection, or for more than one, as a sandbox
 * holds one GitHub token.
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

const hash = (token: string) =>
	createHash('sha256').update(token).digest('hex');

/**
 * One sandbox's GitHub secret over its life: made before the sandbox
 * (providers mount secrets when they create one), its value replaced
 * on each grant refresh, deleted with the sandbox. A run never given a
 * token makes no calls; a sandbox made with none gets none later.
 */
export function run_git_access(
	store: () => GitAccessStore,
	sandbox: string,
	grant: SandboxGrant | null,
) {
	const label = git_access_label(sandbox);
	let token = github_token(grant);
	let ref: GitAccessRef | undefined;
	let written = '';
	const granted = token !== null;

	const write = async (next: string) => {
		if (!ref || written === hash(next)) return;

		await store().replace(ref, next);
		written = hash(next);
	};

	return {
		/** The secret to mount when the sandbox is made; none without a token. */
		async ensure() {
			if (!token || ref) return ref;

			const found = await store().find(label);

			if (found) {
				// Left by a worker that restarted: given the current token.
				ref = found;
				await write(token);
			} else {
				ref = await store().create(label, token);
				written = hash(token);
			}

			return ref;
		},
		async refresh(next: SandboxGrant) {
			token = github_token(next);
			await write(token ?? withdrawn);
		},
		async remove() {
			if (!granted && !ref) return;

			const found = ref ?? (await store().find(label));

			if (found) await store().remove(found);
			ref = undefined;
		},
	};
}

/** Deletes a run's GitHub secret, for the sweep. */
export async function remove_git_access(
	store: GitAccessStore,
	sandbox: string,
) {
	const found = await store.find(git_access_label(sandbox));

	if (found) await store.remove(found);
}
