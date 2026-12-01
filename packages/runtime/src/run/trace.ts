import type {
	ConversationId,
	Storage,
} from '@earendil-works/pi-durable';
import { save_run_spans, type RunForExecution } from '@werkerai/db';
import { read_spans, type ConversationPlace } from '../spans.ts';
import type { SpanHooks } from '../workflow.ts';
import { log } from './events.ts';
import type { RunScope } from './scope.ts';

/** How often a running conversation's spans are written. */
const live_spans_ms = 2_000;

/** Whether the run takes its turns in a workflow task or in its root. */
type RunShape = Pick<RunForExecution, 'workflow' | 'generate'>;

type Places = ReadonlyMap<ConversationId, ConversationPlace>;

type SpanStorage = Pick<Storage, 'scanConversations' | 'scanEntries'>;

/**
 * Where a conversation sits in the run. Steps and generation say so
 * as they start; a run without a workflow has its own conversation;
 * anything else is not placed.
 */
export function place_of(
	places: Places,
	run: RunShape,
	id: ConversationId,
): ConversationPlace {
	return (
		places.get(id) ?? {
			kind: run.workflow || run.generate ? 'other' : 'run',
			step_resume: null,
			step_position: null,
		}
	);
}

/**
 * Writes the spans of one conversation, or of the whole run, from its
 * durable storage. `written` holds what each conversation last wrote,
 * to skip a write that would change nothing. Never throws.
 */
async function write_spans(
	scope: RunScope,
	storage: SpanStorage,
	place: (id: ConversationId) => ConversationPlace,
	written: Map<ConversationId, string>,
	only?: ConversationId,
) {
	try {
		const spans = await read_spans(storage, place, only);

		if (only !== undefined) {
			const next = JSON.stringify(spans);

			if (written.get(only) === next) return;
			written.set(only, next);
		}

		await save_run_spans(
			scope.db,
			scope.workspace_id,
			scope.run_id,
			spans,
		);
	} catch (error) {
		log(scope.run_id, `trace write failed: ${String(error)}`);
	}
}

/**
 * A run's trace. Places are kept in memory: a step's spans are
 * written when it ends, with its place. `step_kind` is what a
 * workflow step is in this run: a factory member's turn runs as a
 * step in its room. Nothing is written until `follow` is given the
 * run's durable storage.
 */
export function run_trace(
	scope: RunScope,
	run: RunShape & Pick<RunForExecution, 'resumes'>,
	step_kind: 'factory_turn' | 'step',
) {
	const places = new Map<ConversationId, ConversationPlace>();

	// Set once the durable storage is open.
	let save_spans: (
		only?: ConversationId,
	) => Promise<void> = async () => {};

	// Conversations taking turns now. Their spans are written while
	// they run, so an open trace follows the run.
	const running = new Set<ConversationId>();
	let follow_spans: ReturnType<typeof setInterval> | undefined;

	const hooks: SpanHooks = {
		conversation: (id, place) => {
			places.set(id, {
				kind: place.kind === 'generation' ? 'generation' : step_kind,
				step_resume: run.resumes,
				step_position: place.kind === 'step' ? place.position : null,
			});
			running.add(id);
		},
		ended: (id) => {
			running.delete(id);

			return save_spans(id);
		},
	};

	/** Starts writing: on `save`, and the running conversations as they go. */
	const follow = (storage: SpanStorage) => {
		// One write at a time, so an older read never lands on a newer one.
		let saving: Promise<void> = Promise.resolve();
		const written = new Map<ConversationId, string>();
		const place = (id: ConversationId) => place_of(places, run, id);

		save_spans = (only) => {
			saving = saving.then(() =>
				write_spans(scope, storage, place, written, only),
			);

			return saving;
		};

		let following = false;

		follow_spans = setInterval(() => {
			if (following) return;
			following = true;
			void Promise.all(
				[...running].map((id) => save_spans(id)),
			).finally(() => {
				following = false;
			});
		}, live_spans_ms);
	};

	return {
		hooks,
		follow,
		/** A conversation outside the workflow that takes turns now. */
		runs_in: (id: ConversationId) => {
			running.add(id);
		},
		/** Writes one conversation's spans, or the whole run's. */
		save: (only?: ConversationId) => save_spans(only),
		/** Stops following; `save` still writes. */
		stop: () => clearInterval(follow_spans),
	};
}

export type RunTrace = ReturnType<typeof run_trace>;
