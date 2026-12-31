import { get_run_workflow } from '#lib/remote/runs.remote.js';
import { invalidate } from '$app/navigation';
import type {
	RunDetail,
	RunEvent,
	RunOutcome,
} from '@werkerai/domain';

/** Stopped: done, failed, or waiting for an answer. */
export const stopped = (status: RunOutcome['status']) =>
	status === 'done' ||
	status === 'failed' ||
	status === 'cancelled' ||
	status === 'needs_input';

/**
 * What a run's event stream (`/runs/[id]/events`) has sent to the page
 * so far: its events, and its status once one arrived.
 */
export class RunStream {
	events = $state<RunEvent[]>([]);
	/** The run as the stream last reported it; unset until it has. */
	live = $state<RunOutcome | undefined>();

	// Bumped after an answer, to follow the run again from the start.
	#restarts = $state(0);

	// Refresh a generated definition once, including after reconnects.
	#definition_seen: string | null = null;
	#run: () => Pick<RunDetail, 'id' | 'is_generating'>;
	#on_trace: () => void;

	/**
	 * `run` reads the run being shown; `on_trace` is called when its
	 * trace was written again, and when it stops.
	 */
	constructor(
		run: () => Pick<RunDetail, 'id' | 'is_generating'>,
		on_trace: () => void,
	) {
		this.#run = run;
		this.#on_trace = on_trace;
	}

	/**
	 * An attachment: follows the run's event stream while the element
	 * is mounted. It reruns when the run changes or `restart` is
	 * called, and closes the stream on teardown.
	 */
	follow = (_node: HTMLElement) => {
		// Read so that `restart` reruns this attachment.
		// oxlint-disable-next-line typescript/no-meaningless-void-operator
		void this.#restarts;
		const id = this.#run().id;
		const source = new EventSource(`/runs/${id}/events`);
		source.addEventListener('run-event', (message) => {
			const event: RunEvent = JSON.parse(message.data);

			if (this.events.some((e) => e.id === event.id)) return;
			this.events.push(event);

			// Generation has just saved the steps and their agents. Only
			// while they are missing: a replayed event must not refetch.
			if (
				event.data?.type === 'generated' &&
				this.#run().is_generating &&
				this.#definition_seen !== id
			) {
				this.#definition_seen = id;
				void get_run_workflow(id).refresh();
				void invalidate(`/runs/${id}`);
			}
		});
		source.addEventListener('run-trace', this.#on_trace);
		source.addEventListener('run-status', (message) => {
			this.live = JSON.parse(message.data);

			if (this.live && stopped(this.live.status)) this.#on_trace();

			if (
				this.live &&
				this.live.status !== 'needs_input' &&
				stopped(this.live.status)
			)
				source.close();
		});

		return () => source.close();
	};

	/** After an answer: forgets what was sent and follows from the start. */
	restart() {
		this.events = [];
		this.live = undefined;
		void invalidate(`/runs/${this.#run().id}`);
		this.#restarts++;
	}
}
