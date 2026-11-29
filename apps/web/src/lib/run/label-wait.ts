import { outcome_label_timeout_ms } from '@werkerai/rules';

/**
 * How long to wait before reading a stopped run again to see its
 * outcome label and the label's usage, which the worker adds after the
 * run stops, within the label's time limit (and a second to spare).
 * Null when it stopped longer ago than that, or has not stopped.
 */
export function label_wait_ms(
	finished_at: string | null,
	now: number,
): number | null {
	if (!finished_at) return null;

	const wait =
		Date.parse(finished_at) + outcome_label_timeout_ms + 1000 - now;

	return wait > 0 ? wait : null;
}
