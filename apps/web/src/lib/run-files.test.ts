import { expect, test } from 'vitest';
import { file_kind, format_bytes } from './run-files.ts';

const file = (name: string, media_type: string, size = 10) => ({
	name,
	media_type,
	size,
});

test('shows each file the way its type allows', () => {
	expect(file_kind(file('a.png', 'image/png'))).toBe('image');
	expect(file_kind(file('a.csv', 'text/csv'))).toBe('csv');
	expect(file_kind(file('a.md', 'text/markdown'))).toBe('markdown');
	expect(file_kind(file('a.json', 'application/json'))).toBe('json');
	expect(file_kind(file('a.html', 'text/html'))).toBe('html');
	expect(file_kind(file('a.zip', 'application/zip'))).toBe('binary');
});

test('downloads large text instead of showing it', () => {
	expect(file_kind(file('a.csv', 'text/csv', 5_000_000))).toBe(
		'binary',
	);
});

test('formats sizes', () => {
	expect(format_bytes(812)).toBe('812 B');
	expect(format_bytes(4200)).toBe('4.2 kB');
	expect(format_bytes(1_300_000)).toBe('1.3 MB');
});
