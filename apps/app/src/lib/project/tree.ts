import type { ProjectFile } from '@werkerai/domain';

/** A folder of a project: its folders, then its files, each by name. */
export type ProjectFolder = {
	name: string;
	path: string;
	folders: ProjectFolder[];
	files: (ProjectFile & { name: string })[];
};

const by_name = (a: { name: string }, b: { name: string }) =>
	a.name.localeCompare(b.name);

/** A project's files as nested folders, from their paths. */
export function project_tree(
	files: readonly ProjectFile[],
): ProjectFolder {
	const root: ProjectFolder = {
		name: '',
		path: '',
		folders: [],
		files: [],
	};

	for (const file of files) {
		const parts = file.path.split('/');
		const name = parts.pop() ?? file.path;
		let folder = root;

		for (const part of parts) {
			let next = folder.folders.find((entry) => entry.name === part);

			if (!next) {
				next = {
					name: part,
					path: folder.path ? `${folder.path}/${part}` : part,
					folders: [],
					files: [],
				};
				folder.folders.push(next);
			}

			folder = next;
		}

		folder.files.push({ ...file, name });
	}

	const sort = (folder: ProjectFolder) => {
		folder.folders.sort(by_name);
		folder.files.sort(by_name);
		folder.folders.forEach(sort);
	};

	sort(root);

	return root;
}

const languages = new Map([
	['json', 'json'],
	['jsonl', 'json'],
	['yaml', 'yaml'],
	['yml', 'yaml'],
	['sql', 'sql'],
	['js', 'javascript'],
	['mjs', 'javascript'],
	['cjs', 'javascript'],
	['jsx', 'tsx'],
	['ts', 'typescript'],
	['mts', 'typescript'],
	['tsx', 'tsx'],
	['svelte', 'svelte'],
	['py', 'python'],
	['sh', 'bash'],
	['bash', 'bash'],
	['md', 'markdown'],
	['markdown', 'markdown'],
	['html', 'html'],
	['htm', 'html'],
	['css', 'css'],
	['diff', 'diff'],
	['patch', 'diff'],
]);

/** The language a file is highlighted as, from its name; else `text`. */
export function file_language(name: string) {
	const extension = name.toLowerCase().split('.').at(-1) ?? '';

	return languages.get(extension) ?? 'text';
}

const image_types = new Map([
	['png', 'image/png'],
	['jpg', 'image/jpeg'],
	['jpeg', 'image/jpeg'],
	['gif', 'image/gif'],
	['webp', 'image/webp'],
	['svg', 'image/svg+xml'],
]);

/** The media type of a file shown as an image, from its name; else null. */
export function image_type(name: string) {
	const extension = name.toLowerCase().split('.').at(-1) ?? '';

	return image_types.get(extension) ?? null;
}
