import { CliError, exit_codes, type ExitCode } from './failure.ts';

/** Prints a result: as JSON when asked for, else as lines. */
export function print<Value>(
	value: Value,
	json: boolean | undefined,
	lines: (value: Value) => readonly string[],
) {
	console.log(
		json
			? JSON.stringify(value, null, 2)
			: lines(value).map(plain).join('\n'),
	);
}

/**
 * Text as a terminal may show it: what an agent wrote could otherwise
 * move the cursor or change the screen.
 */
export const plain = (text: string) =>
	text.replace(/[\p{Cc}]/gu, (control) =>
		control === '\n' || control === '\t' ? control : '',
	);

/** A description on one line, cut short. */
export function one_line(text: string, length = 80) {
	const line = text.replace(/\s+/g, ' ').trim();

	return line.length > length
		? `${line.slice(0, length - 1)}…`
		: line;
}

/**
 * Runs a command's work: a failure is told on stderr, and either way
 * the process ends with its code.
 */
export async function guarded(work: () => Promise<ExitCode | void>) {
	try {
		process.exitCode = (await work()) ?? exit_codes.ok;
	} catch (failure) {
		if (!(failure instanceof CliError)) throw failure;
		console.error(plain(failure.message));
		process.exitCode = failure.code;
	}
}
