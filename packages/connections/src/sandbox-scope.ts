/** Separate Docker resources for installs sharing a sandbox host. */
export function sandbox_scope(namespace: string | undefined) {
	if (!namespace)
		return { prefix: 'werker', run_label: 'werker.run' };

	if (!/^[a-z0-9-]{1,32}$/.test(namespace)) {
		throw new Error('Invalid sandbox installation namespace.');
	}

	return {
		prefix: `werker-${namespace}`,
		run_label: `werker.${namespace}.run`,
	};
}
