import { expect, test } from 'vitest';
import { media_type_for, step_files } from './files.ts';

test('names media types by extension, binary when unknown', () => {
	expect(media_type_for('report.CSV')).toBe('text/csv');
	expect(media_type_for('chart.png')).toBe('image/png');
	expect(media_type_for('data.bin')).toBe('application/octet-stream');
	expect(media_type_for('README')).toBe('application/octet-stream');
});

const saved = {
	project_id: 'project',
	commit_id: 'commit',
	files: [
		{ path: 'out/r.csv', size: 4 },
		{ path: 'README.md', size: 9 },
	],
};

test('listed files are files of the saved version, by either path', () => {
	expect(step_files(['out/r.csv', '/work/README.md'], saved)).toEqual(
		[
			{
				path: '/work/out/r.csv',
				name: 'r.csv',
				media_type: 'text/csv',
				size: 4,
				project_id: 'project',
				commit_id: 'commit',
			},
			{
				path: '/work/README.md',
				name: 'README.md',
				media_type: 'text/markdown',
				size: 9,
				project_id: 'project',
				commit_id: 'commit',
			},
		],
	);
});

test('a file that was not saved is named, with why it may be missing', () => {
	expect(() => step_files(['node_modules/a.js'], saved)).toThrow(
		/node_modules\/a\.js is not a file under \/work/,
	);
	expect(() => step_files(['/etc/passwd'], saved)).toThrow(
		/not a file under \/work/,
	);
	expect(() => step_files(['../out/r.csv'], saved)).toThrow(
		/not a file under \/work/,
	);
});

test('asks for the summary instead when nothing was saved', () => {
	expect(() => step_files(['r.csv'], null)).toThrow(
		/no files in \/work/,
	);
	expect(step_files([], null)).toEqual([]);
});
