import { expect, test } from 'vitest';
import { media_type_for, read_step_files } from './files.ts';

test('names media types by extension, binary when unknown', () => {
	expect(media_type_for('report.CSV')).toBe('text/csv');
	expect(media_type_for('chart.png')).toBe('image/png');
	expect(media_type_for('data.bin')).toBe('application/octet-stream');
	expect(media_type_for('README')).toBe('application/octet-stream');
});

test('reads listed files from the sandbox with their names', async () => {
	const sandbox = {
		name: 'test',
		shell: async () => ({ stdout: '', stderr: '', exit_code: 0 }),
		stop: async () => {},
		refresh_grant: async () => {},
		destroy: async () => {},
		read_file: async (path: string) => ({
			path: `/work/${path}`,
			content: Buffer.from('a,b\n'),
		}),
	};

	await expect(
		read_step_files(sandbox, ['out/r.csv']),
	).resolves.toEqual([
		{
			path: '/work/out/r.csv',
			name: 'r.csv',
			media_type: 'text/csv',
			content: Buffer.from('a,b\n'),
		},
	]);
});

test('asks for the summary instead when there is no sandbox', async () => {
	await expect(read_step_files(null, ['r.csv'])).rejects.toThrow(
		/no sandbox/,
	);
	await expect(read_step_files(null, [])).resolves.toEqual([]);
});
