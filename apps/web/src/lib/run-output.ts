import * as v from 'valibot';

const codemode_args = v.object({ code: v.string() });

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
