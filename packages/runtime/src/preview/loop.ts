import {
	claim_project_preview,
	end_project_preview,
	list_live_project_previews,
	project_previews_channel,
	read_instance_settings,
	record_audit_event,
	type LivePreviewRow,
} from '@werkerai/db';
import { preview_end, type PreviewEnd } from '@werkerai/rules';
import { sandbox_target } from '../sandbox/host.ts';
import { preview_sandbox_changed } from './audit.ts';
import { start_preview, type PreviewWorker } from './start.ts';

/** How often a worker looks for previews to start or end, beside being told. */
const poll_ms = 15_000;

/** Previews one worker starts at once; a running one needs no worker. */
const starting_at_once = 2;

const reason = (cause: unknown) =>
	cause instanceof Error ? cause.message : String(cause);

const ended_as = {
	stopped: { status: 'stopped', error: null },
	expired: { status: 'expired', error: null },
	lost: {
		status: 'failed',
		error:
			'The worker that was starting this preview stopped. Start it again.',
	},
} as const satisfies Record<
	PreviewEnd,
	{ status: 'stopped' | 'expired' | 'failed'; error: string | null }
>;

/**
 * Deletes a preview's sandbox and records how the preview ended. The
 * sandbox goes first: a preview whose sandbox cannot be deleted stays
 * live and is tried again on the next round.
 */
async function end_preview(
	worker: PreviewWorker,
	preview: LivePreviewRow,
	end: PreviewEnd,
) {
	const settings = await read_instance_settings(worker.db);

	if (settings.sandbox_host && preview.status !== 'queued') {
		const { adapter, host } = await sandbox_target(
			worker.db,
			settings,
			worker.master_key,
		);

		await adapter.remove(host, preview.id);
	}

	const ended = await end_project_preview(
		worker.db,
		preview.workspace_id,
		preview.id,
		ended_as[end],
	);

	// The worker that created the sandbox records its delete when it
	// deletes it itself; this one was deleted here.
	if (ended && preview.sandbox)
		void record_audit_event(
			worker.db,
			preview.workspace_id,
			preview_sandbox_changed('deleted', preview, {
				sandbox: preview.sandbox,
			}),
		);
}

/**
 * Starts previews people ask for and ends the ones that were stopped,
 * ran out of time or lost their worker: when a preview is asked for
 * or changes, and every 15 seconds. Returns how to stop looking;
 * previews already running go on until another worker ends them.
 */
export async function start_previews(worker: PreviewWorker) {
	const { db } = worker;
	const starting = new Map<string, AbortController>();
	let working = false;
	let again = false;

	const end_due = async () => {
		for (const preview of await list_live_project_previews(db)) {
			const end = preview_end(preview, Date.now());

			if (!end) continue;

			// One this worker is starting stops at its next step.
			starting.get(preview.id)?.abort(new Error(`preview ${end}`));
			await end_preview(worker, preview, end).catch(
				(cause: unknown) =>
					console.error(
						`preview ${preview.id.slice(0, 8)} could not be ended: ${reason(cause)}`,
					),
			);
		}
	};

	const claim = async () => {
		while (starting.size < starting_at_once) {
			const claimed = await claim_project_preview(db);

			if (!claimed) return;

			const stop = new AbortController();

			starting.set(claimed.id, stop);
			void start_preview(worker, claimed, stop.signal)
				.catch((cause: unknown) =>
					console.error(
						`preview ${claimed.id.slice(0, 8)} failed: ${reason(cause)}`,
					),
				)
				.finally(() => {
					starting.delete(claimed.id);
					void round();
				});
		}
	};

	/** One round at a time; asked for again meanwhile, it goes round once more. */
	const round = async () => {
		if (working) {
			again = true;

			return;
		}

		working = true;

		try {
			do {
				again = false;
				await end_due();
				await claim();
			} while (again);
		} catch (cause) {
			console.error(`preview round failed: ${reason(cause)}`);
		} finally {
			working = false;
		}
	};

	const unlisten = await db.listen(
		project_previews_channel,
		() => void round(),
	);

	const poll = setInterval(() => void round(), poll_ms);

	void round();

	return () => {
		unlisten();
		clearInterval(poll);

		for (const stop of starting.values())
			stop.abort(new Error('the worker is stopping'));
	};
}
