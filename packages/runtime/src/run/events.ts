import type { EntryRecord } from '@earendil-works/pi-durable';
import { insert_run_event, type Db } from '@werkerai/db';
import type { RunEventData } from '@werkerai/domain';

export function log(run_id: string, message: string) {
	console.log(
		`[${new Date().toISOString()}] run ${run_id.slice(0, 8)} ${message}`,
	);
}

/**
 * An answer's text, keeping its line breaks (it is markdown). Tool
 * calls are left out: they are activity, not the answer.
 */
export function answer_of(entry: EntryRecord): string {
	return (entry.model ?? [])
		.flatMap((message) =>
			Array.isArray(message.content)
				? message.content.flatMap((part) =>
						part.type === 'text' ? [part.text] : [],
					)
				: [message.content],
		)
		.join('\n\n')
		.trim();
}

/**
 * An entry's events for the activity log, in order: each text as
 * written, keeping its line breaks (an agent writes markdown), and each
 * tool call on its own as `tool name(arguments)`, which the run page
 * shows as a tool call.
 */
export function activity_of(entry: EntryRecord): string[] {
	return (entry.model ?? [])
		.flatMap((message) =>
			Array.isArray(message.content)
				? message.content.flatMap((part) => {
						if (part.type === 'text') return [part.text.trim()];

						if (part.type === 'toolCall')
							return [
								`tool ${part.name}(${JSON.stringify(part.arguments)})`,
							];

						return [];
					})
				: [message.content.trim()],
		)
		.filter((text) => text !== '');
}

/**
 * Logs a run event and stores it for live views. Writes are chained per
 * run so events keep their order.
 */
export function recorder(
	db: Db,
	workspace_id: string,
	run_id: string,
) {
	let chain = Promise.resolve();

	const record = (
		kind: string,
		text: string,
		data: RunEventData | null = null,
	) => {
		// A creation line still being written is stored for the page
		// that follows it, and logged once, when it is done.
		if (data?.type !== 'creation' || data.done)
			log(
				run_id,
				kind === 'status' ? text : `${kind}: ${text.slice(0, 300)}`,
			);
		chain = chain
			.then(() =>
				insert_run_event(db, workspace_id, run_id, kind, text, data),
			)
			.then(
				() => {},
				(error) => log(run_id, `event write failed: ${error}`),
			);
	};

	return { record, flushed: () => chain };
}

export type Recorder = ReturnType<typeof recorder>;
