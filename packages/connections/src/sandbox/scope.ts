/** Marks every sandbox of this install, so the sweep can list them. */
export const scope_label = 'werker.scope';
export const workspace_label = 'werker.workspace';

/** How many times a provider tries to delete a sandbox before it gives up. */
export const delete_attempts = 3;

/**
 * Separate sandbox resources for installs sharing a provider or host:
 * their prefix, the label of a run's sandbox and a run's sandbox name.
 */
export function sandbox_scope(namespace: string | undefined) {
	if (namespace && !/^[a-z0-9-]{1,32}$/.test(namespace)) {
		throw new Error('Invalid sandbox installation namespace.');
	}

	const prefix = namespace ? `werker-${namespace}` : 'werker';

	return {
		prefix,
		run_label: namespace ? `werker.${namespace}.run` : 'werker.run',
		sandbox_name: (run_id: string) => `${prefix}-run-${run_id}`,
	};
}
