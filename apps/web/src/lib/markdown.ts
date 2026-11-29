import {
	parse_markdown_svelte,
	type NodeBuffer,
} from '@mdsvex/parse';
import {
	buf_children,
	buf_code,
	buf_text,
	buf_text_content,
} from '@mdsvex/parse/buf-utils';
import { kind_to_string } from '@mdsvex/parse/utils';
import * as v from 'valibot';

/** A parsed document: mdsvex's node buffer and the source it indexes. */
export type MarkdownDoc = {
	readonly buf: NodeBuffer;
	readonly source: string;
};

// The buffer's marker for "no node" and for the end of an open node.
const none = 0xffffffff;

/**
 * Markdown as a tree of nodes, for components to render. Nothing is
 * turned into HTML: the parser reads raw HTML and Svelte syntax as
 * nodes, and the components show those as their source text, so model
 * output cannot inject markup or scripts.
 */
export function parse_markdown(text: string): MarkdownDoc {
	const { nodes, source } = parse_markdown_svelte(text);

	return { buf: nodes, source };
}

/** A node's kind by name, such as `paragraph` or `code_fence`. */
export const node_kind = (doc: MarkdownDoc, node: number) =>
	kind_to_string(doc.buf.kind_at(node));

/** A node's children, without the line ends between blocks. */
export const node_children = (doc: MarkdownDoc, node: number) =>
	buf_children(doc.buf, node).filter(
		(child) => node_kind(doc, child) !== 'line_break',
	);

/** The text of a text node, or the code of a code span. */
export const node_text = (doc: MarkdownDoc, node: number) =>
	node_kind(doc, node) === 'code_span'
		? buf_code(doc.buf, node, doc.source).replaceAll('\n', ' ')
		: buf_text(doc.buf, node, doc.source);

/** All the text inside a node, such as an image's description. */
export const node_plain_text = (doc: MarkdownDoc, node: number) =>
	buf_text_content(doc.buf, node, doc.source);

const end_of = (doc: MarkdownDoc, node: number) => {
	const end = doc.buf.end_at(node);

	return end === none ? doc.source.length : end;
};

/**
 * A node as its source text around its children: the way raw HTML,
 * Svelte syntax and unknown directives are shown. The children still
 * render as markdown.
 */
export function source_parts(doc: MarkdownDoc, node: number) {
	const parts: ({ text: string } | { node: number })[] = [];
	let cursor = doc.buf.start_at(node);

	const text_until = (end: number) => {
		const text = doc.source.slice(cursor, end);

		if (text.trim()) parts.push({ text });
	};

	for (const child of node_children(doc, node)) {
		const start = doc.buf.start_at(child);
		text_until(start);
		parts.push({ node: child });
		cursor = Math.max(cursor, start, end_of(doc, child));
	}

	text_until(end_of(doc, node));

	return parts;
}

const fence_meta = v.object({
	info: v.optional(v.string()),
	info_start: v.optional(v.number()),
	info_end: v.optional(v.number()),
});

/** A fenced code block: its language, lower case, and its code. */
export function code_fence(doc: MarkdownDoc, node: number) {
	const meta = v.parse(
		v.fallback(fence_meta, {}),
		doc.buf.metadata_at(node),
	);

	const info =
		meta.info ??
		doc.source.slice(meta.info_start ?? 0, meta.info_end ?? 0);

	return {
		language: info.trim().split(/\s/)[0]?.toLowerCase() || 'text',
		text: buf_code(doc.buf, node, doc.source),
	};
}

/**
 * Whether emphasis is strong, read the CommonMark way models write it:
 * `**a**` and `__a__` are strong, `*a*` and `_a_` are emphasis. The
 * parser reads a doubled mark as one node directly inside another, and
 * `inner` is then the node whose children are the content.
 */
export function emphasis(doc: MarkdownDoc, node: number) {
	const [only, ...rest] = node_children(doc, node);

	const doubled =
		only !== undefined &&
		rest.length === 0 &&
		doc.buf.kind_at(only) === doc.buf.kind_at(node) &&
		doc.buf.start_at(only) === doc.buf.start_at(node) + 1 &&
		doc.buf.end_at(only) === doc.buf.end_at(node) - 1;

	return doubled
		? { strong: true, inner: only }
		: { strong: false, inner: node };
}

const list_meta = v.object({
	ordered: v.optional(v.boolean(), false),
	start: v.optional(v.number()),
});

/** Whether a list is numbered, and the number it starts at. */
export const list_info = (doc: MarkdownDoc, node: number) =>
	v.parse(
		v.fallback(list_meta, { ordered: false }),
		doc.buf.metadata_at(node),
	);

const item_meta = v.object({ checked: v.boolean() });

/** A task item's tick, or undefined for an ordinary item. */
export function task_checked(doc: MarkdownDoc, node: number) {
	const meta = doc.buf.metadata_at(node);

	return v.is(item_meta, meta) ? meta.checked : undefined;
}

const table_meta = v.object({ alignments: v.array(v.string()) });

/** How a table cell's column is aligned: left, right, center or none. */
export function cell_align(doc: MarkdownDoc, cell: number) {
	const row = doc.buf.parent_at(cell);
	const meta = doc.buf.metadata_at(doc.buf.parent_at(row));

	return v.is(table_meta, meta)
		? (meta.alignments[doc.buf.extra_at(cell)] ?? 'none')
		: 'none';
}

const target_meta = v.object({
	href: v.optional(v.string()),
	src: v.optional(v.string()),
	label: v.optional(v.string()),
});

/** A link's `href`, an image's `src` or a footnote's `label`. */
export const node_target = (doc: MarkdownDoc, node: number) =>
	v.parse(v.fallback(target_meta, {}), doc.buf.metadata_at(node));

const directive_meta = v.object({
	name: v.string(),
	args: v.optional(v.record(v.string(), v.unknown()), {}),
});

/**
 * A directive, `::name[label](key=value)`: its name, its label as
 * text and its arguments as strings. Null for a node that is not one.
 */
export function directive(doc: MarkdownDoc, node: number) {
	const meta = doc.buf.metadata_at(node);

	if (!v.is(directive_meta, meta)) return null;

	const label = node_children(doc, node).find(
		(child) => node_kind(doc, child) === 'directive_label',
	);

	return {
		name: meta.name,
		label:
			label === undefined ? '' : node_plain_text(doc, label).trim(),
		args: Object.fromEntries(
			Object.entries(meta.args ?? {}).map(([key, value]) => [
				key,
				String(value),
			]),
		),
	};
}

/** What a directive's component is given. */
export type DirectiveProps = NonNullable<
	ReturnType<typeof directive>
>;

/** The file a `::file` directive names: its label, or its `path`. */
export const directive_file_path = (props: DirectiveProps) =>
	(props.label || props.args.path || '').trim();

/** A link target that is safe to follow, or null. */
export function safe_href(href: string) {
	const value = href.trim();

	if (value.startsWith('#')) return value;

	try {
		const url = new URL(value);

		return ['http:', 'https:', 'mailto:'].includes(url.protocol)
			? url.href
			: null;
	} catch {
		return null;
	}
}

/** A node and every node inside it, in document order. */
export const all_nodes = (doc: MarkdownDoc, node = 0): number[] => [
	node,
	...node_children(doc, node).flatMap((child) =>
		all_nodes(doc, child),
	),
];

/**
 * The path a node shows a file by, as written: a ```file block or a
 * `::file` directive. Empty for any other node.
 */
export function shown_file_path(doc: MarkdownDoc, node: number) {
	const kind = node_kind(doc, node);

	if (kind === 'code_fence') {
		const fence = code_fence(doc, node);

		return fence.language === 'file' ? fence.text.trim() : '';
	}

	if (kind !== 'directive_leaf') return '';
	const found = directive(doc, node);

	return found?.name === 'file' ? directive_file_path(found) : '';
}

/**
 * Paths and names the markdown shows with ```file blocks or `::file`
 * directives, as written and as paths under /work.
 */
export function shown_files(text: string) {
	const doc = parse_markdown(text);
	const shown = new Set<string>();

	for (const node of all_nodes(doc)) {
		const path = shown_file_path(doc, node);

		if (!path) continue;
		shown.add(path);

		if (!path.startsWith('/'))
			shown.add(`/work/${path.replace(/^\.\//, '')}`);
	}

	return shown;
}

// Kinds whose children are separate blocks, joined with a space.
const block_lists = new Set([
	'root',
	'list',
	'block_quote',
	'table',
	'table_row',
]);

/** A node's text without its markup, each block apart. */
function plain(doc: MarkdownDoc, node: number): string {
	const children = node_children(doc, node);

	if (!children.length) return node_text(doc, node);

	return children
		.map((child) => plain(doc, child))
		.join(block_lists.has(node_kind(doc, node)) ? ' ' : '');
}

/** Markdown as one line of plain text, for a table cell. */
export const markdown_line = (text: string) =>
	plain(parse_markdown(text), 0).replace(/\s+/g, ' ').trim();
