import type { GitAccessStore } from './git-access.ts';

// Daytona keeps a run's GitHub token as an organization Secret allowed
// only for GitHub's hosts. A sandbox mounts it as GH_TOKEN, which holds
// a placeholder (`dtn_secret_…`); Daytona's proxy swaps in the token,
// also inside Git's Basic credentials. Managing Secrets needs an API
// key with `manage:secrets`.

/** What the adapter uses of Daytona's Secrets. */
export type DaytonaSecrets = {
	create(params: {
		name: string;
		value: string;
		hosts: string[];
	}): Promise<{ id: string; name: string }>;
	list(query: { name: string; cursor?: string }): Promise<{
		items: { id: string; name: string }[];
		nextCursor?: string | null;
	}>;
	update(
		id: string,
		params: { value: string },
	): Promise<{ id: string }>;
	delete(id: string): Promise<void>;
};

/** Mounts the run's GitHub Secret as GH_TOKEN, when it has one. */
export const git_mount = (name: string | undefined) =>
	name ? { secrets: { GH_TOKEN: name } } : {};

/** The only hosts Daytona sends the token to. */
const github_hosts = ['github.com', 'api.github.com'];

/**
 * Daytona's Secrets as `run_git_access` uses them. A Secret is mounted
 * by name; its ID changes or deletes it. `missing` says whether an
 * error is Daytona's "not found".
 */
export function daytona_git_store(
	secrets: DaytonaSecrets,
	missing: (cause: unknown) => boolean,
): GitAccessStore {
	return {
		async find(label) {
			let cursor: string | undefined;

			// The name filter matches partly, so the exact name is picked.
			do {
				const page = await secrets.list(
					cursor ? { name: label, cursor } : { name: label },
				);

				const found = page.items.find((item) => item.name === label);

				if (found) return { id: found.id, name: found.name };
				cursor = page.nextCursor ?? undefined;
			} while (cursor);

			return null;
		},

		async create(label, token) {
			const made = await secrets.create({
				name: label,
				value: token,
				hosts: github_hosts,
			});

			return { id: made.id, name: made.name };
		},

		async replace(ref, token) {
			await secrets.update(ref.id, { value: token });
		},

		async remove(ref) {
			await secrets.delete(ref.id).catch((cause: unknown) => {
				if (!missing(cause)) throw cause;
			});
		},
	};
}
