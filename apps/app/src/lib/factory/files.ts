/**
 * A version's changed files with the ones a person reads first: files
 * under a hidden folder or file (`.svelte-kit/`, `.env.example`) go
 * after the rest, each group in its own order.
 */
export function readable_first<File extends { path: string }>(
	files: readonly File[],
) {
	const hidden = (file: File) =>
		file.path.split('/').some((part) => part.startsWith('.'));

	return [
		...files.filter((file) => !hidden(file)),
		...files.filter(hidden),
	];
}
