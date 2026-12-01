/**
 * Rows of a CSV (or TSV with `delimiter`), RFC 4180 style: quoted
 * fields may hold delimiters, quotes ("") and line breaks. Stops after
 * `max_rows` so a large file stays cheap to show.
 */
export function parse_csv(
	text: string,
	options: { delimiter?: string; max_rows?: number } = {},
): string[][] {
	const delimiter = options.delimiter ?? ',';
	const max_rows = options.max_rows ?? Infinity;
	const rows: string[][] = [];
	let row: string[] = [];
	let field = '';
	let quoted = false;

	for (let index = 0; index < text.length; index++) {
		const char = text[index]!;

		if (quoted) {
			if (char === '"' && text[index + 1] === '"') {
				field += '"';
				index++;
			} else if (char === '"') {
				quoted = false;
			} else {
				field += char;
			}
		} else if (char === '"' && field === '') {
			quoted = true;
		} else if (char === delimiter) {
			row.push(field);
			field = '';
		} else if (char === '\n' || char === '\r') {
			if (char === '\r' && text[index + 1] === '\n') index++;
			row.push(field);
			rows.push(row);

			if (rows.length >= max_rows) return rows;
			row = [];
			field = '';
		} else {
			field += char;
		}
	}

	if (field !== '' || row.length) {
		row.push(field);
		rows.push(row);
	}

	return rows;
}
