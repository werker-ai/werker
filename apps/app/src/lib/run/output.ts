import * as v from 'valibot';

const codemode_args = v.object({ code: v.string() });

/** A request or instructions longer than this are folded. */
const folded_chars = 280;

/** Whether a request or a run's instructions are long enough to fold. */
export function long_request(text: string): boolean {
	return text.length > folded_chars;
}

/** A request split into what shows folded and what opens below it. */
export type FoldedRequest = {
	readonly head: string;
	readonly rest: string;
};

/**
 * Splits a long request into what shows folded and the rest. It cuts
 * at the last line break in the first `folded_chars` characters, or
 * at a space if there is no break past halfway, so `head` and `rest`
 * read as written when shown one under the other.
 */
export function fold_request(text: string): FoldedRequest {
	if (!long_request(text)) return { head: text, rest: '' };

	const start = text.slice(0, folded_chars);
	let line = start.lastIndexOf('\n');

	// At the first break of a blank line, so `rest` keeps the gap.
	while (line > 0 && text[line - 1] === '\n') line -= 1;

	const cut =
		line >= folded_chars / 2 ? line : start.lastIndexOf(' ');

	if (cut <= 0)
		return { head: start, rest: text.slice(folded_chars) };

	return { head: text.slice(0, cut), rest: text.slice(cut + 1) };
}

/** How to show a piece of run output: optional plain lead-in, then code. */
export type OutputParts = {
	readonly lead: string;
	readonly code: string;
	readonly language: 'json' | 'javascript' | 'markdown' | 'text';
};

/**
 * Finds JSON in tool and step output (often after a lead-in such as
 * "Script completed … Output:") and pretty-prints it for highlighting.
 * Anything else is shown as plain text.
 */
export function output_parts(text: string): OutputParts {
	const start = text.search(/[{[]/);

	if (start >= 0) {
		try {
			const value: unknown = JSON.parse(text.slice(start));

			return {
				lead: text.slice(0, start).trim(),
				code: JSON.stringify(value, null, 2),
				language: 'json',
			};
		} catch {
			// Not JSON, or JSON cut short; fall through to plain text.
		}
	}

	return { lead: '', code: text, language: 'text' };
}

/**
 * The script in codemode's arguments, `{"code":"…"}`. The worker stores
 * at most 160 characters of a tool call's arguments, so the JSON is often
 * cut short; the script is then read up to where it stops.
 */
export function codemode_parts(
	args: string,
	cut_short_note: string,
): OutputParts | null {
	try {
		const parsed = v.safeParse(codemode_args, JSON.parse(args));

		return parsed.success
			? { lead: '', code: parsed.output.code, language: 'javascript' }
			: null;
	} catch {
		const match = /^\{"code":"([\s\S]*)$/.exec(args);

		if (!match) return null;

		// Undo JSON string escapes; a cut may split one, so it is left as is.
		const code = match[1]
			.replace(/\\n/g, '\n')
			.replace(/\\t/g, '\t')
			.replace(/\\"/g, '"')
			.replace(/\\\\/g, '\\');

		return {
			lead: cut_short_note,
			code: `${code}…`,
			language: 'javascript',
		};
	}
}

/** A piece of a run's instructions: prose, or a line of JSON data. */
export type InstructionPart =
	| { readonly kind: 'text'; readonly text: string }
	| { readonly kind: 'json'; readonly code: string };

/**
 * Splits a run's instructions into prose and JSON. A line that is a
 * whole JSON object or array (such as a room's messages, which a
 * factory puts in a member's prompt) is pretty-printed for
 * highlighting; everything else stays as written.
 */
export function instruction_parts(text: string): InstructionPart[] {
	const parts: InstructionPart[] = [];
	let prose: string[] = [];

	const flush = () => {
		const joined = prose.join('\n').trim();

		if (joined) parts.push({ kind: 'text', text: joined });
		prose = [];
	};

	for (const line of text.split('\n')) {
		const trimmed = line.trim();

		if (/^[{[]/.test(trimmed) && /[}\]]$/.test(trimmed)) {
			try {
				const value: unknown = JSON.parse(trimmed);

				flush();
				parts.push({
					kind: 'json',
					code: JSON.stringify(value, null, 2),
				});
				continue;
			} catch {
				// Not JSON; keep the line as prose.
			}
		}

		prose.push(line);
	}

	flush();

	return parts;
}
