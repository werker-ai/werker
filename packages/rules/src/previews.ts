import {
	preview_stale_ms,
	type PreviewStatus,
} from '@werkerai/domain';

/** What a worker reads of a live preview to decide whether it ends. */
export type LivePreview = {
	status: PreviewStatus;
	/** When a person asked for it to be stopped; null when nobody did. */
	stop_requested_at: string | null;
	expires_at: string;
	/** When a worker last reported on it. */
	reported_at: string;
};

/** Why a live preview ends now. */
export type PreviewEnd = 'stopped' | 'expired' | 'lost';

/**
 * Whether a live preview ends at `now`, and why; null while it goes
 * on. A person's stop comes first, then its time running out. One a
 * worker claimed and then stopped reporting on while starting it is
 * `lost`: that worker is gone. A running preview needs no worker, and
 * a queued one waits for one.
 */
export function preview_end(
	preview: LivePreview,
	now: number,
): PreviewEnd | null {
	if (preview.stop_requested_at) return 'stopped';

	if (Date.parse(preview.expires_at) <= now) return 'expired';

	const starting =
		preview.status === 'sandbox' ||
		preview.status === 'installing' ||
		preview.status === 'starting';

	if (
		starting &&
		now - Date.parse(preview.reported_at) > preview_stale_ms
	)
		return 'lost';

	return null;
}
