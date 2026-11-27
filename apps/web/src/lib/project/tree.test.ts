import { expect, test } from 'vitest';
import { file_language, image_type, project_tree } from './tree.ts';

test('paths become folders first, then files, each by name', () => {
	const tree = project_tree([
		{ path: 'src/lib/b.js', size: 2 },
		{ path: 'README.md', size: 9 },
		{ path: 'src/a.js', size: 1 },
		{ path: 'docs/guide.md', size: 4 },
	]);

	expect(tree.folders.map((folder) => folder.path)).toEqual([
		'docs',
		'src',
	]);
	expect(tree.files.map((file) => file.name)).toEqual(['README.md']);

	const src = tree.folders[1];

	expect(src?.files).toEqual([
		{ path: 'src/a.js', size: 1, name: 'a.js' },
	]);
	expect(src?.folders[0]?.path).toBe('src/lib');
	expect(src?.folders[0]?.files[0]?.path).toBe('src/lib/b.js');
});

test('a project with no files is an empty folder', () => {
	expect(project_tree([])).toEqual({
		name: '',
		path: '',
		folders: [],
		files: [],
	});
});

test('a file is highlighted by its extension, or as text', () => {
	expect(file_language('todo.JS')).toBe('javascript');
	expect(file_language('package.json')).toBe('json');
	expect(file_language('README.md')).toBe('markdown');
	expect(file_language('src/app.ts')).toBe('typescript');
	expect(file_language('index.html')).toBe('html');
	expect(file_language('Makefile')).toBe('text');
});

test('a picture is known by its extension', () => {
	expect(image_type('charts/Signups.PNG')).toBe('image/png');
	expect(image_type('logo.svg')).toBe('image/svg+xml');
	expect(image_type('data.csv')).toBeNull();
});
