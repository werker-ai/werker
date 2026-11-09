import { expect, test } from 'vitest';
import {
	markdown_tokens,
	safe_href,
	shown_files,
} from './markdown.ts';

test('keeps raw HTML as a token, never as markup', () => {
	const [paragraph] = markdown_tokens('Hi <script>alert(1)</script>');
	expect(paragraph?.type).toBe('paragraph');
	expect(JSON.stringify(paragraph)).toContain('<script>');
});

test('reads fenced blocks with their language', () => {
	const [block] = markdown_tokens('```csv\na,b\n1,2\n```');
	expect(block).toMatchObject({
		type: 'code',
		lang: 'csv',
		text: 'a,b\n1,2',
	});
});

test('follows only web, mail and in-page links', () => {
	expect(safe_href('https://example.com/a')).toBe(
		'https://example.com/a',
	);
	expect(safe_href('mailto:a@example.com')).toBe(
		'mailto:a@example.com',
	);
	expect(safe_href('#top')).toBe('#top');
	expect(safe_href('javascript:alert(1)')).toBeNull();
	expect(safe_href('data:text/html,hi')).toBeNull();
	expect(safe_href('/relative')).toBeNull();
});

test('finds files shown with file blocks, not ones only mentioned', () => {
	expect([
		...shown_files(
			'See /work/a.svg.\n\n```file\nreport.csv\n```\n\n```file\n/work/b.png\n```',
		),
	]).toEqual(['report.csv', '/work/report.csv', '/work/b.png']);
});
