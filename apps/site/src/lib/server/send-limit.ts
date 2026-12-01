const hour_ms = 60 * 60_000;

/** No second email for the same request within this. */
const repeat_ms = 10 * 60_000;

/** Most emails an hour: the form is open to anyone. */
const most_an_hour = 100;

/**
 * The emails sent in the last hour, in this process only: a
 * restart forgets. `ask` counts a request it answers `send`; `recent`
 * was just emailed; `full` has reached the hour's limit. `forget` a
 * request whose email was not sent, so it can be tried again.
 */
export function send_limit(now: () => number = Date.now) {
	let sent: { request: string; at: number }[] = [];

	return {
		ask(request: string): 'send' | 'recent' | 'full' {
			const at = now();

			sent = sent.filter((email) => at - email.at < hour_ms);

			if (
				sent.some(
					(email) =>
						email.request === request && at - email.at < repeat_ms,
				)
			)
				return 'recent';

			if (sent.length >= most_an_hour) return 'full';

			sent.push({ request, at });

			return 'send';
		},
		forget(request: string) {
			const last = sent.findLastIndex(
				(email) => email.request === request,
			);

			if (last >= 0) sent.splice(last, 1);
		},
	};
}
