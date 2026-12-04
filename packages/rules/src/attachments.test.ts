import {
	attachment_mb,
	attachment_request_bytes,
	max_project_bytes,
	request_body_limit,
} from '@werkerai/domain';
import { expect, test } from 'vitest';
import {
	attachment_name,
	attachment_names,
	attachment_problem,
	is_model_image,
	is_text_attachment,
} from './attachments.ts';

const limits = { count: 2, file_mb: 1 };

test('a name keeps no folders, hidden dot or control characters', () => {
	expect(attachment_name('../../etc/passwd')).toBe('passwd');
	expect(attachment_name('C:\\Users\\me\\shot.png')).toBe('shot.png');
	expect(attachment_name('.env')).toBe('env');
	expect(attachment_name('a\u0000b\nc.txt')).toBe('abc.txt');
	expect(attachment_name('  ')).toBe('file');
});

test('a long name is shortened and keeps its extension', () => {
	const name = attachment_name(`${'a'.repeat(300)}.png`);

	expect(name).toHaveLength(120);
	expect(name.endsWith('.png')).toBe(true);
});

test('names are made unique, ignoring case', () => {
	expect(attachment_names(['a.png', 'A.png', 'a.png', 'b'])).toEqual([
		'a.png',
		'A (2).png',
		'a (3).png',
		'b',
	]);
});

test('files over the count or size, or empty, are refused', () => {
	const file = (name: string, size: number) => ({ name, size });

	expect(attachment_problem([file('a', 1)], limits)).toBeNull();
	expect(
		attachment_problem(
			[file('a', 1), file('b', 1), file('c', 1)],
			limits,
		),
	).toBe('Attach at most 2 files.');
	expect(attachment_problem([file('a', 0)], limits)).toBe(
		'a is empty.',
	);
	expect(
		attachment_problem([file('big', attachment_mb + 1)], limits),
	).toBe('big is larger than 1 MB.');
});

test('files that fit individually must also fit the project', () => {
	const files = Array.from({ length: 10 }, () => ({
		name: 'file',
		size: 25 * attachment_mb,
	}));

	expect(
		attachment_problem(files, { count: 10, file_mb: 25 }),
	).toContain(`${max_project_bytes / attachment_mb} MB`);
});

test('only common image types are shown to a model', () => {
	expect(is_model_image('image/png')).toBe(true);
	expect(is_model_image('image/svg+xml')).toBe(false);
	expect(is_text_attachment('text/csv')).toBe(true);
	expect(is_text_attachment('application/json')).toBe(true);
	expect(is_text_attachment('application/pdf')).toBe(false);
});

test('the body limit covers the highest limits as base64', () => {
	expect(request_body_limit).toBe(
		attachment_request_bytes({ count: 10, file_mb: 25 }),
	);
	expect(request_body_limit).toBeGreaterThan(10 * 25 * attachment_mb);
});
