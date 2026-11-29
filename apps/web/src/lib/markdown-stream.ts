import { PFMParser } from '@mdsvex/parse';
import { TreeBuilder } from '@mdsvex/parse/tree-builder';
import type { MarkdownDoc } from './markdown.js';

/** Line ends as the parser reads them, so offsets index `source`. */
const normalized = (text: string) => text.replace(/\r\n?/g, '\n');

/**
 * Markdown parsed as it is written, as a model's answer streams in:
 * each `update` feeds the parser only what was added since the last,
 * and the line being written shows as it arrives. Text that does not
 * extend the last (an answer clipped from the front, or a new one) is
 * parsed again from the start. A finished answer is parsed whole with
 * `parse_markdown`, which gives the same nodes.
 */
export function markdown_stream() {
	let builder = new TreeBuilder(64);
	let parser = new PFMParser(builder);
	let source = '';
	let shown = false;

	const restart = () => {
		builder = new TreeBuilder(64);
		parser = new PFMParser(builder);
		parser.init();
		source = '';
		shown = false;
	};

	restart();

	return {
		/** The document for `text` so far. */
		update(text: string): MarkdownDoc {
			const next = normalized(text);

			if (!next.startsWith(source)) restart();

			// The parser must not see the ends that show the open line.
			if (shown) builder.hide_open_text();
			parser.feed(next.slice(source.length));
			source = next;
			builder.show_open_text(source);
			shown = true;

			return { buf: builder.get_buffer(), source };
		},
	};
}
