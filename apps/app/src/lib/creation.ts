import type { RunEvent, RunStatus } from '@werkerai/domain';

/** One line of what creation said or did, as it stands now. */
export type CreationLine = {
	readonly line: string;
	readonly kind:
		| 'thinking'
		| 'saying'
		| 'looking'
		| 'lookup'
		| 'brief'
		| 'asked'
		| 'setup';
	readonly text: string;
	/** Still being written: only the newest line of a working creation. */
	readonly live: boolean;
	/** For `looking`: connection names read; null is the list of them. */
	readonly looked: readonly (string | null)[];
	/** When the line first appeared, as its first event's `at`. */
	readonly since: string;
};

/**
 * Where creation stands: waiting for a worker, working, waiting for
 * details, saved (its first run follows), unable to create the work,
 * or stopped by the person.
 */
export type CreationStage =
	| 'queued'
	| 'working'
	| 'asking'
	| 'saved'
	| 'failed'
	| 'stopped';

export type CreationView = {
	readonly stage: CreationStage;
	/** A worker has picked the request up at least once. */
	readonly started: boolean;
	/** In the order each line first appeared. */
	readonly lines: readonly CreationLine[];
	/** Steps of the saved work, once it is saved. */
	readonly saved_steps: number | null;
	/** Why the work cannot be created, when creation said so. */
	readonly refused: string | null;
	/** The team made instead of an agent or workflow, when one was. */
	readonly factory: {
		readonly id: string;
		readonly name: string;
	} | null;
};

function stage_of(status: RunStatus, saved: boolean): CreationStage {
	if (status === 'cancelled') return 'stopped';

	if (status === 'failed') return 'failed';

	if (saved || status === 'done') return 'saved';

	if (status === 'needs_input') return 'asking';

	return status === 'queued' ? 'queued' : 'working';
}

/**
 * What the creation page shows, from what the run's events say they
 * are about (`RunEvent.data`); their text is never parsed. Events with
 * the same `line` are one line as it grows: the latest replaces the
 * earlier ones, in the place the line first appeared.
 */
export function creation_view(
	events: readonly RunEvent[],
	status: RunStatus,
): CreationView {
	const lines = new Map<string, Omit<CreationLine, 'live'>>();
	const unfinished = new Set<string>();
	let started = false;
	let saved_steps: number | null = null;
	let refused: string | null = null;
	let factory: CreationView['factory'] = null;

	for (const { data, at } of events) {
		if (!data) continue;

		// Each attempt starts here: after an answer or a setup stop,
		// creation plans again, and only that attempt's lines are shown.
		if (data.type === 'generating') {
			started = true;
			lines.clear();
			unfinished.clear();
			refused = null;
		} else if (data.type === 'generated') {
			started = true;
			saved_steps = data.steps.length;
		} else if (data.type === 'factory') {
			started = true;
			factory = { id: data.factory_id, name: data.name };
		} else if (data.type === 'creation') {
			started = true;

			if (data.kind === 'refused') {
				refused = data.text;
				// Its last words are the reason, shown once, as the reason.
				lines.delete(data.line);
				unfinished.delete(data.line);
				continue;
			}

			// Setting an existing key keeps its first place in the order.
			lines.set(data.line, {
				line: data.line,
				kind: data.kind,
				// What a model reasons is never shown, though runs before
				// 2026-11-29 stored it: only that it is thinking.
				text: data.kind === 'thinking' ? '' : data.text,
				looked: (data.looked ?? []).map((read) => read.connection),
				since: lines.get(data.line)?.since ?? at,
			});

			if (data.done) unfinished.delete(data.line);
			else unfinished.add(data.line);
		}
	}

	const stage = stage_of(
		status,
		saved_steps !== null || factory !== null,
	);

	const ordered = [...lines.values()];
	const newest = ordered.at(-1)?.line;

	return {
		stage,
		started,
		saved_steps,
		refused,
		factory,
		lines: ordered.flatMap((line) => {
			const live =
				stage === 'working' &&
				line.line === newest &&
				unfinished.has(line.line);

			// A line that never got its text, and no longer will.
			if (!live && line.kind !== 'looking' && !line.text.trim())
				return [];

			return [{ ...line, live }];
		}),
	};
}

/**
 * The page that takes over once an event says the work is saved: the
 * run's own page, or the factory's when a team was made. Null for any
 * other event.
 */
export function saved_page(
	run_id: string,
	event: Pick<RunEvent, 'data'>,
): string | null {
	if (event.data?.type === 'generated') return `/runs/${run_id}`;

	if (event.data?.type === 'factory')
		return `/factories/${event.data.factory_id}`;

	return null;
}
