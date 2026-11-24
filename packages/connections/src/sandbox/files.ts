/** The most output one command may return. */
export const max_output_bytes = 16 * 1024 * 1024;

/**
 * Prints a file's resolved path, after checking it is a regular file
 * under /work and not over the limit. The path and limit are
 * arguments, never part of the script, so a file name cannot inject
 * commands. Exit codes say what was wrong.
 */
export const check_file_script = `case "$1" in /*) q="$1" ;; *) q="/work/$1" ;; esac
[ -e "$q" ] || exit 3
p=$(readlink -f -- "$q") || exit 3
case "$p" in /work/*) ;; *) exit 4 ;; esac
[ -f "$p" ] || exit 5
s=$(stat -c %s -- "$p") || exit 3
[ "$s" -le "$2" ] || { echo "$s"; exit 6; }
printf '%s\n' "$p"`;

/** The same check, then the file's bytes as base64. */
export const read_file_script = `${check_file_script}
base64 "$p" | tr -d '\n'`;

const read_file_problems = new Map([
	[3, 'does not exist'],
	[4, 'is outside /work'],
	[5, 'is not a file'],
]);

/**
 * Throws a message a model can act on when `check_file_script` refused
 * the file.
 */
export function check_file_result(
	path: string,
	max_bytes: number,
	result: { stdout: string; stderr: string; exit_code: number },
) {
	if (result.exit_code === 6) {
		throw new Error(
			`${path} is ${result.stdout.trim()} bytes; files can be at most ${max_bytes} bytes.`,
		);
	}

	if (result.exit_code !== 0) {
		const problem =
			read_file_problems.get(result.exit_code) ??
			`could not be read (${result.stderr.trim() || `exit ${result.exit_code}`})`;

		throw new Error(`${path} ${problem}.`);
	}
}

/**
 * What `read_file_script` printed, as the file: its resolved path and
 * bytes. Throws a message a model can act on for a refused read.
 */
export function read_file_result(
	path: string,
	max_bytes: number,
	result: { stdout: string; stderr: string; exit_code: number },
) {
	check_file_result(path, max_bytes, result);

	const split = result.stdout.indexOf('\n');

	return {
		path: result.stdout.slice(0, split),
		content: Buffer.from(result.stdout.slice(split + 1), 'base64'),
	};
}
