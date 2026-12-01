import { expect, test } from 'vitest';
import { markdown_stream } from './markdown-stream.ts';
import {
	node_children,
	node_kind,
	node_text,
	parse_markdown,
	type MarkdownDoc,
} from './markdown.ts';

/** A document as kinds and text, to compare two parses. */
function outline(doc: MarkdownDoc, node = 0): string {
	const kind = node_kind(doc, node);
	const children = node_children(doc, node);

	if (kind === 'text' || kind === 'code_span')
		return `${kind}(${node_text(doc, node)})`;

	return `${kind}[${children.map((child) => outline(doc, child)).join(' ')}]`;
}

/** Feeds `text` `size` characters at a time; the last document. */
function streamed(text: string, size: number) {
	const stream = markdown_stream();
	let doc = stream.update('');

	for (let end = size; end < text.length + size; end += size)
		doc = stream.update(text.slice(0, end));

	return doc;
}

const answer = [
	"I'll **check** the repo and `list` its issues.",
	'',
	'- one *item*',
	'- two items',
	'',
	'Done.',
	'',
	'',
].join('\n');

test('a streamed answer ends as the same nodes as one parsed whole', () => {
	const whole = outline(parse_markdown(answer));

	for (const size of [1, 3, 7, 40, answer.length])
		expect(outline(streamed(answer, size))).toBe(whole);
});

test('shows the line still being written', () => {
	const doc = markdown_stream().update('Checking **the** re');

	expect(outline(doc)).toBe(
		'root[paragraph[text(Checking ) strong_emphasis[strong_emphasis[text(the)]] text( re)]]',
	);
});

test('starts again when the text does not extend the last', () => {
	const stream = markdown_stream();
	stream.update('First answer, **bold**');

	expect(outline(stream.update('…second'))).toBe(
		'root[paragraph[text(…second)]]',
	);
});

test('reads Windows line ends as the parser does', () => {
	const stream = markdown_stream();
	stream.update('a\r');

	expect(outline(stream.update('a\r\n\r\nb'))).toBe(
		outline(parse_markdown('a\n\nb')),
	);
});
