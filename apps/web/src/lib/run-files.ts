import type { RunFile } from '@werkerai/domain';

/** Text files larger than this download instead of showing. */
export const max_preview_bytes = 1024 * 1024;

/**
 * How a run file is shown: as an image, a table, markdown, highlighted
 * text in a language (`json`, `python`, …, or `text`), or not at all
 * (`binary`: download only). HTML is shown as its source, never run.
 */
export function file_kind(
	file: Pick<RunFile, 'name' | 'media_type' | 'size'>,
) {
	const type = file.media_type;

	if (type.startsWith('image/')) return 'image';

	if (file.size > max_preview_bytes) return 'binary';

	if (type === 'text/csv') return 'csv';

	if (type === 'text/tab-separated-values') return 'tsv';

	if (type === 'text/markdown') return 'markdown';

	if (type === 'application/json' || type === 'application/x-ndjson')
		return 'json';

	if (type === 'text/html') return 'html';

	if (type === 'application/yaml') return 'yaml';

	if (type === 'application/sql') return 'sql';

	if (type === 'text/javascript') return 'javascript';

	if (type === 'text/x-python') return 'python';

	if (type === 'text/x-shellscript') return 'bash';

	if (type.startsWith('text/') || type === 'application/xml')
		return 'text';

	return 'binary';
}

/** A size such as 812 B, 4.2 kB or 1.3 MB. */
export function format_bytes(size: number) {
	if (size < 1000) return `${size} B`;

	if (size < 1_000_000) return `${(size / 1000).toFixed(1)} kB`;

	return `${(size / 1_000_000).toFixed(1)} MB`;
}
