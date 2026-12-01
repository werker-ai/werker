/** What the command exits with, so a script can tell what happened. */
export const exit_codes = {
	ok: 0,
	/** It failed, or the run did. */
	failed: 1,
	/** The command was not used as it takes. */
	usage: 2,
	/** The run is waiting for an answer. */
	needs_answer: 3,
	/** The key is missing, refused or may not do this. */
	refused: 4,
	/** Still going when the time to follow it ran out. */
	still_going: 5,
} as const;

export type ExitCode = (typeof exit_codes)[keyof typeof exit_codes];

/** A failure to tell the person about, and the code to exit with. */
export class CliError extends Error {
	readonly code: ExitCode;

	constructor(message: string, code: ExitCode = exit_codes.failed) {
		super(message);
		this.name = 'CliError';
		this.code = code;
	}
}

export const usage = (message: string) =>
	new CliError(message, exit_codes.usage);
