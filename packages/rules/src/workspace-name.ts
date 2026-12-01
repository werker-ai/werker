/** The most characters a workspace's (tenant's) name may have. */
export const workspace_name_length = 60;

/** What is wrong with a workspace's name, or null when it can be saved. */
export function workspace_name_problem(name: string) {
	const length = name.trim().length;

	if (!length) return 'Enter a name.';

	if (length > workspace_name_length)
		return `Keep the name to ${workspace_name_length} characters.`;

	return null;
}
