import { readFileSync } from 'node:fs';
import { text } from 'node:stream/consumers';
import { usage } from './failure.ts';

/** Everything on stdin; refuses to wait for someone to type it. */
export async function read_stdin(what: string) {
	if (process.stdin.isTTY) throw usage(`Pipe ${what} in on stdin.`);

	return text(process.stdin);
}

export function read_file(path: string) {
	try {
		return readFileSync(path, 'utf8');
	} catch {
		throw usage(`${path} could not be read.`);
	}
}

/**
 * Text given as words, in a file, or on stdin (`-`): the last two need
 * no quoting.
 */
export async function given_text(
	words: readonly string[],
	file: string | undefined,
	what: string,
) {
	if (file && words.length)
		throw usage(`Give ${what} as words or with --file, not both.`);

	const piped =
		file === '-' || (words.length === 1 && words[0] === '-');

	const written = file && !piped ? read_file(file) : words.join(' ');
	const given = piped ? await read_stdin(what) : written;

	if (!given.trim())
		throw usage(
			`Give ${what} as words, with --file <path>, or - for stdin.`,
		);

	return given.trim();
}

/** A comma-separated list of IDs. */
export const ids = (list: string | undefined) =>
	(list ?? '')
		.split(',')
		.map((id) => id.trim())
		.filter(Boolean);

/** A whole number of at least `least`, from a flag. */
export function whole_number(text: string, flag: string, least = 0) {
	const number = Number(text);

	if (!text.trim() || !Number.isInteger(number) || number < least)
		throw usage(`--${flag} takes a whole number from ${least}.`);

	return number;
}
