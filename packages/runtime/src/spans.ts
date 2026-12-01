import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type {
	ConversationId,
	ConversationRecord,
	Cursor,
	EntryRecord,
	Storage,
} from '@earendil-works/pi-durable';
import type { ConversationKind, RunSpan } from '@werkerai/domain';
import * as v from 'valibot';
import {
	input_limit,
	prompt_limit,
	redact_text,
	response_limit,
	summarize_text,
	summary_text,
	summary_text_limit,
	type Json,
} from './redact.ts';

/**
 * Run traces: one span per model turn and per tool call, read from a
 * run's durable conversations. Durations come from the messages'
 * `durationMs` where it is set, else from timestamp differences; see
 * apps/site/src/content/docs/engineering/observability.md.
 */

type Message = NonNullable<EntryRecord['model']>[number];

type Assistant = Extract<Message, { role: 'assistant' }>;

type ToolResult = Extract<Message, { role: 'toolResult' }>;

type ToolCall = Extract<
	Assistant['content'][number],
	{ type: 'toolCall' }
>;

/** Where a conversation sits in its run. */
export type ConversationPlace = {
	readonly kind: ConversationKind;
	readonly step_resume: number | null;
	readonly step_position: number | null;
};

const iso = (ms: number) => new Date(ms).toISOString();

/** Milliseconds, never negative; null when not known. */
const millis = (value: number | null | undefined) =>
	value === null || value === undefined || !Number.isFinite(value)
		? null
		: Math.max(0, Math.round(value));

/** The text parts of a message's content. */
function text_of(content: Message['content']): string {
	return Array.isArray(content)
		? content
				.flatMap((part) => (part.type === 'text' ? [part.text] : []))
				.join('\n')
		: String(content);
}

// The exit code a tool reports in its details (Werker's shell reports
// `exit_code`), as my-pi's failure details read it.
const exit_code_source = v.object({
	exit_code: v.optional(v.number()),
	exitCode: v.optional(v.number()),
});

// The input keys the trace shows, in my-pi's order; `code` is Werker's
// Code Mode script.
const input_keys = [
	'command',
	'path',
	'file_path',
	'pattern',
	'query',
	'url',
	'action',
	'code',
] as const;

const input_values = v.object(
	Object.fromEntries(
		input_keys.map((key) => [key, v.optional(v.string())]),
	),
);

/**
 * A tool call's input: the value of its first well-known key (such as
 * the command) up to 2,000 characters, else its arguments as JSON.
 */
function input_summary(args: Json | undefined): string | null {
	const known = v.safeParse(input_values, args);

	if (known.success) {
		for (const key of input_keys) {
			const value = known.output[key];

			if (value)
				return summarize_text(redact_text(value), input_limit);
		}
	}

	const text = summary_text(args, input_limit);

	return text === '{}'
		? null
		: text && summarize_text(text, response_limit);
}

type Pending = {
	readonly call: ToolCall;
	readonly turn_key: string;
	readonly turn_index: number;
	readonly turn_started: number;
	/** When the model's response ended; null when its duration is not known. */
	readonly turn_ended: number | null;
	readonly seq: number;
	result?: ToolResult;
};

type Base = Pick<
	RunSpan,
	| 'conversation_id'
	| 'conversation_kind'
	| 'step_resume'
	| 'step_position'
>;

/** Where a turn sits among its conversation's spans. */
type TurnPlace = {
	readonly turn_key: string;
	readonly seq: number;
	readonly turn_index: number;
	/** The prompt, when this is the first turn after it. */
	readonly prompt: string | null;
};

/** A model turn's span. */
function turn_span(
	base: Base,
	message: Assistant,
	turn: TurnPlace,
): RunSpan {
	const failed = message.stopReason === 'error';

	const said = text_of(
		message.content.filter((part) => part.type === 'text'),
	);

	return {
		...base,
		span_key: turn.turn_key,
		seq: turn.seq,
		turn_index: turn.turn_index,
		kind: 'turn',
		started_at: iso(message.timestamp),
		duration_ms: millis(message.durationMs),
		model: `${message.provider}/${message.model}`,
		response_model:
			message.responseModel && message.responseModel !== message.model
				? message.responseModel
				: null,
		input_tokens: message.usage.input,
		output_tokens: message.usage.output,
		cache_read_tokens: message.usage.cacheRead,
		cache_write_tokens: message.usage.cacheWrite,
		cost_usd: message.usage.cost.total,
		stop_reason: message.stopReason,
		tool_name: null,
		tool_call_id: null,
		parent_tool_call_id: null,
		turn_key: null,
		is_error: failed,
		error_text:
			failed && message.errorMessage
				? summarize_text(
						redact_text(message.errorMessage),
						response_limit,
					)
				: null,
		exit_code: null,
		input_summary: turn.prompt
			? summarize_text(redact_text(turn.prompt), prompt_limit)
			: null,
		// Visible text only, never thinking or tool arguments.
		output_summary: summarize_text(redact_text(said), response_limit),
	};
}

/**
 * Spans of one conversation from its entries, oldest first. Entries a
 * fork inherited from another conversation are left out: they are that
 * conversation's spans.
 */
export function spans_of(
	conversation_id: ConversationId,
	entries: readonly EntryRecord[],
	place: ConversationPlace,
): RunSpan[] {
	const spans: RunSpan[] = [];
	const calls = new Map<string, Pending>();
	let seq = 0;
	let prompt: string | null = null;
	let turn_index = 0;

	const base: Base = {
		conversation_id: String(conversation_id),
		conversation_kind: place.kind,
		step_resume: place.step_resume,
		step_position: place.step_position,
	};

	for (const entry of entries) {
		if (entry.conversationId !== conversation_id) continue;

		for (const [index, message] of (entry.model ?? []).entries()) {
			if (message.role === 'user') {
				prompt = text_of(message.content);
				// Turns are counted again after each prompt.
				turn_index = 0;
				continue;
			}

			if (message.role === 'toolResult') {
				const pending = calls.get(message.toolCallId);

				if (pending) pending.result = message;
				continue;
			}

			if (message.role !== 'assistant') continue;

			const turn_key = `turn:${entry.id}:${index}`;
			const duration = millis(message.durationMs);

			spans.push(
				turn_span(base, message, {
					turn_key,
					seq: seq++,
					turn_index,
					prompt,
				}),
			);
			// The prompt belongs to the first turn after it.
			prompt = null;

			// A response that failed or was stopped part-way may hold tool
			// calls the model had started to write; none of them ran.
			const ran =
				message.stopReason !== 'error' &&
				message.stopReason !== 'aborted';

			for (const part of ran ? message.content : []) {
				if (part.type !== 'toolCall') continue;
				calls.set(part.id, {
					call: part,
					turn_key,
					turn_index,
					turn_started: message.timestamp,
					turn_ended:
						duration === null ? null : message.timestamp + duration,
					seq: seq++,
				});
			}

			turn_index += 1;
		}
	}

	for (const pending of calls.values())
		spans.push(...tool_spans(base, pending));

	return spans.sort((a, b) => a.seq - b.seq);
}

/**
 * A failed call's output: it is what explains the error. Else why its
 * arguments were refused, if they were.
 */
function tool_error(
	result: ToolResult | undefined,
	output: string,
	call: ToolCall,
): string | null {
	if (result?.isError)
		return summarize_text(output, response_limit) || null;

	return call.argumentsError
		? summarize_text(
				redact_text(call.argumentsError),
				summary_text_limit,
			)
		: null;
}

/** A tool call's span, and the spans of the calls it made. */
function tool_spans(base: Base, pending: Pending): RunSpan[] {
	const { call, result } = pending;
	const reported = millis(result?.durationMs);

	// Its own duration when recorded; otherwise from the end of the
	// model's response to the result, as my-pi falls back to the
	// difference of the start and end timestamps.
	const started =
		result && reported !== null
			? result.timestamp - reported
			: (pending.turn_ended ?? pending.turn_started);

	const duration =
		reported ??
		(result && pending.turn_ended !== null
			? millis(result.timestamp - pending.turn_ended)
			: null);

	const output = result ? redact_text(text_of(result.content)) : '';
	const exit = v.safeParse(exit_code_source, result?.details);

	const span: RunSpan = {
		...base,
		span_key: `tool:${call.id}`,
		seq: pending.seq,
		turn_index: pending.turn_index,
		kind: 'tool',
		started_at: iso(started),
		duration_ms: duration,
		model: null,
		response_model: null,
		input_tokens: result?.usage?.input ?? 0,
		output_tokens: result?.usage?.output ?? 0,
		cache_read_tokens: result?.usage?.cacheRead ?? 0,
		cache_write_tokens: result?.usage?.cacheWrite ?? 0,
		cost_usd: result?.usage?.cost.total ?? 0,
		stop_reason: null,
		tool_name: call.name,
		tool_call_id: call.id,
		parent_tool_call_id: null,
		turn_key: pending.turn_key,
		is_error: result?.isError ?? Boolean(call.argumentsError),
		// Failures keep their output: it is what explains the error.
		error_text: tool_error(result, output, call),
		exit_code: exit.success
			? (exit.output.exit_code ?? exit.output.exitCode ?? null)
			: null,
		input_summary: input_summary(call.arguments),
		output_summary: result
			? summarize_text(output, summary_text_limit) || null
			: null,
	};

	// Nested calls have no start time of their own: they are laid out
	// one after another from the start of the call that made them.
	let offset = 0;
	const nested: RunSpan[] = [];

	for (const [index, child] of (
		result?.nestedCalls?.calls ?? []
	).entries()) {
		const child_ms = millis(child.durationMs);
		const id = child.id || `${call.id}:${index}`;

		nested.push({
			...base,
			span_key: `nested:${call.id}:${id}`,
			seq: pending.seq,
			turn_index: pending.turn_index,
			kind: 'tool',
			started_at: iso(started + offset),
			duration_ms: child_ms,
			model: null,
			response_model: null,
			input_tokens: 0,
			output_tokens: 0,
			cache_read_tokens: 0,
			cache_write_tokens: 0,
			cost_usd: 0,
			stop_reason:
				child.status === 'unfinished' ? 'unfinished' : null,
			tool_name: child.name,
			tool_call_id: id,
			parent_tool_call_id: call.id,
			turn_key: pending.turn_key,
			is_error: child.status === 'error',
			error_text: child.error
				? summarize_text(redact_text(child.error), response_limit)
				: null,
			exit_code: null,
			input_summary: input_summary(child.arguments),
			output_summary: null,
		});
		offset += child_ms ?? 0;
	}

	return [span, ...nested];
}

/** Every page of a scan, oldest first. */
async function all_pages<T>(
	scan: (cursor: Cursor | undefined) => Promise<{
		readonly items: readonly T[];
		readonly next?: Cursor;
	}>,
) {
	const items: T[] = [];
	let cursor: Cursor | undefined;

	do {
		const page = await scan(cursor);
		items.push(...page.items);
		cursor = page.next;
	} while (cursor);

	return items;
}

/**
 * Spans of a run's conversations from its durable storage: one
 * conversation, or all of them. `place` says where each sits.
 */
export async function read_spans(
	storage: Pick<Storage, 'scanConversations' | 'scanEntries'>,
	place: (conversation_id: ConversationId) => ConversationPlace,
	only?: ConversationId,
): Promise<RunSpan[]> {
	const conversations = only
		? [only]
		: (
				await all_pages<ConversationRecord>((cursor) =>
					storage.scanConversations(
						{ order: 'ascending' },
						100,
						cursor,
						BACKGROUND_CONTEXT,
					),
				)
			).map((conversation) => conversation.id);

	const spans: RunSpan[] = [];

	for (const conversation_id of conversations) {
		const entries = await all_pages<EntryRecord>((cursor) =>
			storage.scanEntries(
				{ conversationId: conversation_id, order: 'ascending' },
				200,
				cursor,
				BACKGROUND_CONTEXT,
			),
		);

		spans.push(
			...spans_of(conversation_id, entries, place(conversation_id)),
		);
	}

	return spans;
}
