import * as v from 'valibot';

// What a failed remote function throws: the server's error body.
const remote_failure = v.object({
	body: v.object({ message: v.string() }),
});

/** The message a remote function failed with, or the error as text. */
export function failure_message(cause: unknown): string {
	const failure = v.safeParse(remote_failure, cause);

	return failure.success
		? failure.output.body.message
		: String(cause);
}
