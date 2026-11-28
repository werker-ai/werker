import type { RunEventData } from '@werkerai/domain';
import * as v from 'valibot';

/** One line of what creation is doing, as a `creation` run event carries it. */
export type CreationLine = Omit<
	Extract<RunEventData, { type: 'creation' }>,
	'type'
>;

type Looked = NonNullable<CreationLine['looked']>[number];

/**
 * What the feed reads of the generation conversation: its entries,
 * oldest first, and its live document (`pi.live`) while a model answer
 * or a tool is in flight.
 */
export type CreationView = {
	readonly entries: readonly { readonly model?: readonly object[] }[];
	readonly live?: object | undefined;
};

// A model message, as far as the feed reads it. A partial answer may
// lack any field, so every one is optional.
const part_schema = v.object({
	type: v.string(),
	text: v.optional(v.string()),
	thinking: v.optional(v.string()),
	redacted: v.optional(v.boolean()),
	id: v.optional(v.string()),
	name: v.optional(v.string()),
	// A tool call's arguments, as far as a lookup's line reads them.
	arguments: v.optional(
		v.looseObject({ about: v.optional(v.string()) }),
	),
});

const nested_call_schema = v.object({
	name: v.string(),
	args: v.optional(v.string()),
});

const message_schema = v.object({
	role: v.string(),
	content: v.optional(v.union([v.string(), v.array(part_schema)])),
	timestamp: v.optional(v.number()),
	toolCallId: v.optional(v.string()),
	toolName: v.optional(v.string()),
	details: v.optional(
		v.nullable(
			v.object({ calls: v.optional(v.array(nested_call_schema)) }),
		),
	),
});

const live_schema = v.object({
	generation: v.optional(
		v.object({ message: v.optional(message_schema) }),
	),
	nestedTools: v.optional(
		v.array(
			v.object({
				parentCallId: v.string(),
				name: v.string(),
				arguments: v.optional(
					v.object({ connection_id: v.optional(v.string()) }),
				),
			}),
		),
	),
});

type FeedMessage = v.InferOutput<typeof message_schema>;

type Part = v.InferOutput<typeof part_schema>;

type LiveState = v.InferOutput<typeof live_schema>;

/** The tool whose calls are the generator looking at what is connected. */
const looking_tool = 'codemode';

/** The tool whose calls are the generator looking something up on the web. */
const lookup_tool = 'look_up';

/** Longest text one line carries; the end is kept, as it is the newest. */
const feed_line_limit = 4000;

const clipped = (text: string) => {
	const trimmed = text.trim();

	return trimmed.length > feed_line_limit
		? `…${trimmed.slice(-feed_line_limit)}`
		: trimmed;
};

/** The messages of the conversation that the feed can read. */
function read_messages(view: CreationView): FeedMessage[] {
	return view.entries.flatMap((entry) =>
		(entry.model ?? []).flatMap((message) => {
			const parsed = v.safeParse(message_schema, message);

			return parsed.success ? [parsed.output] : [];
		}),
	);
}

/** What a call looked at: every connection, or one by its name. */
function looked_at(
	names: ReadonlyMap<string, string>,
	name: string,
	connection_id?: string,
): Looked[] {
	if (name === 'connections_list') return [{ connection: null }];

	const connection = connection_id
		? names.get(connection_id)
		: undefined;

	return name === 'mcp_list_tools' && connection
		? [{ connection }]
		: [];
}

/** A finished look lists its calls in its result. */
function finished_looks(
	messages: readonly FeedMessage[],
	names: ReadonlyMap<string, string>,
) {
	const finished = new Map<string, Looked[]>();

	for (const message of messages) {
		if (
			message.role !== 'toolResult' ||
			message.toolName !== looking_tool ||
			!message.toolCallId
		)
			continue;

		finished.set(
			message.toolCallId,
			(message.details?.calls ?? []).flatMap((call) =>
				looked_at(
					names,
					call.name,
					/"connection_id":"([^"]+)"/.exec(call.args ?? '')?.[1],
				),
			),
		);
	}

	return finished;
}

/**
 * Adds to `memory` what the running looks have read: their calls are
 * in the live document until they end.
 */
function remember_running(
	nested: NonNullable<LiveState['nestedTools']>,
	names: ReadonlyMap<string, string>,
	memory: Map<string, Looked[]>,
) {
	for (const call of nested) {
		const seen = memory.get(call.parentCallId) ?? [];

		const next = looked_at(
			names,
			call.name,
			call.arguments?.connection_id,
		);

		memory.set(call.parentCallId, [
			...seen,
			...next.filter(
				(item) =>
					!seen.some((other) => other.connection === item.connection),
			),
		]);
	}
}

type Answer = { message: FeedMessage; done: boolean };

/** The model's answers in order: the finished ones, then a partial one. */
function answers_of(
	messages: readonly FeedMessage[],
	partial: FeedMessage | undefined,
): Answer[] {
	const answers: Answer[] = messages.flatMap((message) =>
		message.role === 'assistant' ? [{ message, done: true }] : [],
	);

	// The partial answer is dropped in the commit that adds its entry;
	// one that is already an entry is not a new answer.
	if (
		partial &&
		!answers.some(
			(answer) =>
				partial.timestamp !== undefined &&
				answer.message.timestamp === partial.timestamp,
		)
	)
		answers.push({ message: partial, done: false });

	return answers;
}

const unique = (items: readonly Looked[]) =>
	items.filter(
		(item, index) =>
			items.findIndex(
				(other) => other.connection === item.connection,
			) === index,
	);

/** What the looks have read: the finished ones, and the running ones. */
type Looks = {
	readonly finished: ReadonlyMap<string, Looked[]>;
	readonly memory: ReadonlyMap<string, Looked[]>;
	/** The tool calls that have a result. */
	readonly ended: ReadonlySet<string>;
};

/** The line one part of an answer gives, if it gives one. */
function part_lines(
	part: Part,
	line: string,
	complete: boolean,
	looks: Looks,
): CreationLine[] {
	if (part.type === 'thinking' && !part.redacted) {
		const text = clipped(part.thinking ?? '');

		return text
			? [{ line, kind: 'thinking', text, done: complete }]
			: [];
	}

	if (part.type === 'text') {
		const text = clipped(part.text ?? '');

		return text
			? [{ line, kind: 'saying', text, done: complete }]
			: [];
	}

	if (
		part.type === 'toolCall' &&
		part.name === looking_tool &&
		part.id
	) {
		const result = looks.finished.get(part.id);

		return [
			{
				line,
				kind: 'looking',
				text: '',
				done: result !== undefined,
				looked: unique(result ?? looks.memory.get(part.id) ?? []),
			},
		];
	}

	if (
		part.type === 'toolCall' &&
		part.name === lookup_tool &&
		part.id
	)
		return [
			{
				line,
				kind: 'lookup',
				// What it is looking up, in the generator's words.
				text: clipped(part.arguments?.about ?? ''),
				done: looks.ended.has(part.id),
			},
		];

	return [];
}

/**
 * The lines of a generation conversation: what its model thought and
 * said, each time it looked at what is connected, and each thing it
 * looked up on the web, in order. A
 * line's id is its place in the conversation (`prefix`, the model
 * answer's number, the part's number), so the line a partial answer
 * starts is the line its finished answer completes.
 *
 * `names` gives a connection's name by its id. `memory` keeps what a
 * running look has read so far, since the live document drops a
 * call's nested calls when it ends.
 */
export function creation_lines(
	view: CreationView,
	names: ReadonlyMap<string, string>,
	prefix: string,
	memory: Map<string, Looked[]> = new Map(),
): CreationLine[] {
	const messages = read_messages(view);
	const live = v.safeParse(live_schema, view.live ?? {});
	const state: LiveState = live.success ? live.output : {};
	const finished = finished_looks(messages, names);

	const ended = new Set(
		messages.flatMap((message) =>
			message.role === 'toolResult' && message.toolCallId
				? [message.toolCallId]
				: [],
		),
	);

	remember_running(state.nestedTools ?? [], names, memory);

	return answers_of(messages, state.generation?.message).flatMap(
		({ message, done }, turn) => {
			const parts = Array.isArray(message.content)
				? message.content
				: [];

			return parts.flatMap((part, index) =>
				part_lines(
					part,
					`${prefix}${turn}.${index}`,
					// A part is complete once the answer is, or a later part began.
					done || index < parts.length - 1,
					{ finished, memory, ended },
				),
			);
		},
	);
}

/**
 * Publishes a generation conversation's lines as they change. A line
 * still being written is published at most every `interval_ms`; one
 * that is done is published at once. `finish` publishes whatever is
 * left, every line done, and stops the feed.
 */
export function creation_feed({
	prefix,
	names,
	publish,
	interval_ms = 700,
}: {
	prefix: string;
	names: ReadonlyMap<string, string>;
	publish: (line: CreationLine) => void;
	interval_ms?: number;
}) {
	const memory = new Map<string, Looked[]>();
	const published = new Map<string, string>();
	let pending: CreationLine[] = [];
	let timer: ReturnType<typeof setTimeout> | undefined;
	let last = 0;
	let said: string | undefined;

	const flush = () => {
		if (timer) clearTimeout(timer);
		timer = undefined;
		last = Date.now();

		for (const line of pending) {
			const text = JSON.stringify(line);

			if (published.get(line.line) === text) continue;
			published.set(line.line, text);
			publish(line);
		}
	};

	const take = (view: CreationView) => {
		pending = creation_lines(view, names, prefix, memory);
		said =
			pending.findLast((line) => line.kind === 'saying')?.line ??
			said;
	};

	return {
		update(view: CreationView) {
			take(view);

			// A line that has just finished is worth showing at once.
			const finished = pending.some(
				(line) =>
					line.done &&
					published.get(line.line) !== JSON.stringify(line),
			);

			const wait = last + interval_ms - Date.now();

			if (finished || wait <= 0) flush();
			else timer ??= setTimeout(flush, wait);
		},
		finish(view: CreationView) {
			take(view);
			pending = pending.map((line) => ({ ...line, done: true }));
			flush();
		},
		/** The line of the last thing the generator said, if it said anything. */
		last_said: () => said,
	};
}
