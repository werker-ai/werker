import * as v from 'valibot';

/**
 * What has been heard so far, per stretch of speech (the provider's
 * item), in the order each was first heard.
 */
export type Transcript = {
	readonly order: readonly string[];
	readonly text: Readonly<Record<string, string>>;
};

export const empty_transcript: Transcript = { order: [], text: {} };

const prefix = 'conversation.item.input_audio_transcription.';

// OpenAI's live transcription events: `delta` adds words to an item,
// `completed` gives the item's final text.
const transcription_event = v.variant('type', [
	v.object({
		type: v.literal(`${prefix}delta`),
		item_id: v.string(),
		delta: v.string(),
	}),
	v.object({
		type: v.literal(`${prefix}completed`),
		item_id: v.string(),
		transcript: v.string(),
	}),
	v.object({
		type: v.literal(`${prefix}failed`),
		item_id: v.string(),
	}),
]);

/** One thing the provider said about a stretch of speech. */
export type TranscriptionEvent = v.InferOutput<
	typeof transcription_event
>;

/**
 * The transcription event in a message from the provider; undefined
 * for its other messages and for anything that is not one.
 */
export function read_transcription_event(
	message: string,
): TranscriptionEvent | undefined {
	let json: unknown;

	try {
		json = JSON.parse(message);
	} catch {
		return undefined;
	}

	const parsed = v.safeParse(transcription_event, json);

	return parsed.success ? parsed.output : undefined;
}

/** Whether the event ends a stretch of speech: its final text, or a failure. */
export function ends_item(event: TranscriptionEvent) {
	return event.type !== `${prefix}delta`;
}

/**
 * The transcript after one provider event. A delta is added to its
 * item; a completed item's text replaces what its deltas built; a
 * failed item keeps what was heard.
 */
export function heard(
	transcript: Transcript,
	event: TranscriptionEvent,
): Transcript {
	if (event.type === `${prefix}failed`) return transcript;

	const known = event.item_id in transcript.text;

	return {
		order: known
			? transcript.order
			: [...transcript.order, event.item_id],
		text: {
			...transcript.text,
			[event.item_id]:
				'delta' in event
					? (transcript.text[event.item_id] ?? '') + event.delta
					: event.transcript,
		},
	};
}

/** Everything heard, as one line of text. */
export function spoken(transcript: Transcript) {
	return transcript.order
		.map((id) => (transcript.text[id] ?? '').trim())
		.filter(Boolean)
		.join(' ');
}

/**
 * What the box holds: what was there before dictation started, then
 * what was heard, with one space between them when both have text.
 */
export function with_spoken(before: string, transcript: Transcript) {
	const said = spoken(transcript);

	if (!said) return before;

	if (!before.trim()) return said;

	return /\s$/.test(before) ? before + said : `${before} ${said}`;
}
