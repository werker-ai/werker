import type { JsonValue } from '@werkerai/domain';
import * as v from 'valibot';

/**
 * What the two processes say to each other, one JSON message a line.
 * The child is not trusted: what it sends is checked before it is used.
 */
/** A value from a parsed message: JSON by then, whatever it holds. */
export const json = v.custom<JsonValue>(() => true);

export const start_message = v.object({
	type: v.literal('start'),
	code: v.string(),
	functions: v.array(v.string()),
	timeout_ms: v.number(),
	memory_bytes: v.number(),
});

export const answer_message = v.object({
	type: v.literal('answer'),
	id: v.number(),
	/** What the function gave; absent when it failed. */
	value: v.optional(json),
	/** Why it failed. */
	error: v.optional(v.string()),
});

export const call_message = v.object({
	type: v.literal('call'),
	id: v.number(),
	name: v.string(),
	input: v.optional(json),
});

export const done_message = v.object({
	type: v.literal('done'),
	/** The script's value as JSON; absent when it failed. */
	value: v.optional(json),
	error: v.optional(v.string()),
	output: v.array(v.string()),
});

export const from_parent = v.variant('type', [
	start_message,
	answer_message,
]);

export const from_child = v.variant('type', [
	call_message,
	done_message,
]);

export type FromParent = v.InferOutput<typeof from_parent>;

export type FromChild = v.InferOutput<typeof from_child>;

export type StartMessage = v.InferOutput<typeof start_message>;
