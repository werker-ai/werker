/**
 * The process one script runs in. It is started with no environment and
 * Node's permissions (run.ts), and has nothing but what its parent
 * answers.
 */
import {
	InlineCodemodeSandbox,
	loadQuickJSWasm,
} from '@earendil-works/pi-codemode';
import type { JsonValue } from '@werkerai/domain';
import { createInterface } from 'node:readline';
import * as v from 'valibot';
import {
	from_parent,
	json,
	type FromChild,
	type StartMessage,
} from './protocol.ts';

type Waiting = {
	resolve: (value: JsonValue | undefined) => void;
	reject: (cause: Error) => void;
};

const waiting = new Map<number, Waiting>();
let calls = 0;

const send = (message: FromChild) =>
	new Promise<void>((sent) => {
		process.stdout.write(`${JSON.stringify(message)}\n`, () =>
			sent(),
		);
	});

/** Asks the parent to do what a function does. */
const ask = (name: string, input: JsonValue | undefined) =>
	new Promise<JsonValue | undefined>((resolve, reject) => {
		const id = ++calls;

		waiting.set(id, { resolve, reject });
		void send({ type: 'call', id, name, input });
	});

async function run(start: StartMessage) {
	const sandbox = new InlineCodemodeSandbox({
		wasm: loadQuickJSWasm(),
		timeoutMs: start.timeout_ms,
		memoryLimitBytes: start.memory_bytes,
		// The parent's deadline stops a script that never awaits.
		interruptBudget: Number.MAX_SAFE_INTEGER,
		tools: start.functions.map((name) => ({
			name,
			execute: (input) => ask(name, v.parse(v.optional(json), input)),
		})),
	});

	const result = await sandbox.execute(start.code);

	const output = result.output.flatMap((item) =>
		item.type === 'text' ? [item.text] : [],
	);

	await send(
		result.ok
			? {
					type: 'done',
					value: v.parse(v.optional(json), result.value),
					output,
				}
			: {
					type: 'done',
					error: result.error.message,
					output,
				},
	);
	process.exit(0);
}

createInterface({ input: process.stdin }).on('line', (line) => {
	const message = v.parse(from_parent, JSON.parse(line));

	if (message.type === 'start') {
		void run(message);

		return;
	}

	const asked = waiting.get(message.id);

	waiting.delete(message.id);

	if (message.error === undefined) asked?.resolve(message.value);
	else asked?.reject(new Error(message.error));
});
