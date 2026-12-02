import { expect, test } from 'vitest';
import {
	all_nodes,
	code_fence,
	directive,
	emphasis,
	markdown_line,
	node_kind,
	parse_markdown,
	safe_href,
	shown_files,
	source_parts,
} from './markdown.ts';

/** The first node of a kind, in document order. */
function find(doc: ReturnType<typeof parse_markdown>, kind: string) {
	const found = all_nodes(doc).find(
		(node) => node_kind(doc, node) === kind,
	);

	if (found === undefined) throw new Error(`No ${kind} node`);

	return found;
}

test('keeps raw HTML as source text, never as markup', () => {
	const doc = parse_markdown('Hi <script>alert(1)</script>');

	expect(source_parts(doc, find(doc, 'html'))).toEqual([
		{ text: '<script>alert(1)</script>' },
	]);
});

test('shows HTML tags as text around the markdown inside them', () => {
	const doc = parse_markdown(
		'A <b onclick="x()">very **bold**</b> move',
	);

	const html = find(doc, 'html');
	const parts = source_parts(doc, html);

	expect(parts[0]).toEqual({ text: '<b onclick="x()">' });
	expect(parts.at(-1)).toEqual({ text: '</b>' });
	expect(parts.filter((part) => 'node' in part)).toHaveLength(2);
});

test('reads fenced blocks with their language', () => {
	const doc = parse_markdown('```CSV title\na,b\n1,2\n```');

	expect(code_fence(doc, find(doc, 'code_fence'))).toEqual({
		language: 'csv',
		text: 'a,b\n1,2',
	});
});

test('reads doubled marks as strong and single marks as emphasis', () => {
	const strong = (text: string, kind: string) => {
		const doc = parse_markdown(text);

		return emphasis(doc, find(doc, kind)).strong;
	};

	expect(strong('**a**', 'strong_emphasis')).toBe(true);
	expect(strong('__a__', 'emphasis')).toBe(true);
	expect(strong('*a*', 'strong_emphasis')).toBe(false);
	expect(strong('_a_', 'emphasis')).toBe(false);
});

test('reads a directive’s name, label and arguments', () => {
	const doc = parse_markdown('::file[out/a.csv](rows=20, wide=true)');

	expect(directive(doc, find(doc, 'directive_leaf'))).toEqual({
		name: 'file',
		label: 'out/a.csv',
		args: { rows: '20', wide: 'true' },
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

test('finds files shown with file directives', () => {
	expect([
		...shown_files('::file[./c.csv]\n\n::file(path="/work/d.png")'),
	]).toEqual(['./c.csv', '/work/c.csv', '/work/d.png']);
});

test('markdown becomes one line of plain text for a table cell', () => {
	expect(
		markdown_line(
			'## cv0 PR #57 — **BUILD: pass**\n\n- Repo: `spences10/cv0`\n- Tests: *pass*',
		),
	).toBe('cv0 PR #57 — BUILD: pass Repo: spences10/cv0 Tests: pass');
});
