export const base = '';
export const assets = '';

export const resolve = (
	path: string,
	params: Record<string, string> = {},
) =>
	path.replace(
		/\[(?:\.\.\.)?(\w+)\]/g,
		(_, key) => params[key] ?? '',
	);
