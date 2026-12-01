import type { JsonValue } from '@werkerai/domain';
import { spawn, type ChildProcess } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import * as v from 'valibot';
import { script_limits } from './limits.ts';
import {
	from_child,
	type FromChild,
	type FromParent,
} from './protocol.ts';
import { take_slot } from './slots.ts';

export type ScriptResult =
	| { ok: true; value: JsonValue; output: readonly string[] }
	| { ok: false; error: string; output: readonly string[] };

export type ScriptRequest = {
	readonly code: string;
	/** Whose script it is: each may have only a few running. */
	readonly owner: string;
	/** What the script may call, as `tools.<name>(input)`. */
	readonly functions: readonly string[];
	/** Does what a function does. It checks the input and permission. */
	readonly call: (
		name: string,
		input: JsonValue,
	) => Promise<JsonValue>;
	/** Stops the script, as when whoever asked has gone. */
	readonly signal?: AbortSignal | undefined;
	readonly timeout_ms?: number;
};

/**
 * The child's file. Resolved by name, because the app's build holds
 * this module in a file of its own somewhere else.
 */
export const child_path = () =>
	createRequire(import.meta.url).resolve('@werkerai/scripts/child');

/**
 * Node's own limits on the child: it reads only code, and writes,
 * starts and connects to nothing. Node before 25 does not limit the
 * network; the script has none either way, as QuickJS has no such thing.
 */
export function child_arguments(path: string) {
	const own = resolve(dirname(path), '..');
	const repository = resolve(own, '../..');

	return [
		'--permission',
		`--allow-fs-read=${own}/`,
		`--allow-fs-read=${repository}/node_modules/`,
		`--allow-fs-read=${repository}/packages/domain/`,
		`--max-old-space-size=${script_limits.heap_mb}`,
		'--disable-warning=ExperimentalWarning',
		path,
	];
}

function start_child() {
	const path = child_path();

	return spawn(process.execPath, child_arguments(path), {
		// Nothing of Werker's: no keys, no addresses.
		env: {},
		cwd: dirname(path),
		stdio: ['pipe', 'pipe', 'ignore'],
	});
}

/** Reads the child's messages; one too long or malformed is a failure. */
function on_messages(
	child: ChildProcess,
	handle: (message: FromChild) => void,
	fail: (error: string) => void,
) {
	let pending = '';

	child.stdout?.setEncoding('utf8');
	child.stdout?.on('data', (chunk: string) => {
		pending += chunk;

		const lines = pending.split('\n');

		pending = lines.pop() ?? '';

		if (pending.length > script_limits.message)
			return fail('The script sent too much.');

		for (const line of lines) {
			const message = read_message(line);

			if (!message) return fail('The script process failed.');
			handle(message);
		}

		return undefined;
	});
}

function read_message(line: string) {
	try {
		return v.parse(from_child, JSON.parse(line));
	} catch {
		return undefined;
	}
}

const failure_text = (cause: unknown) =>
	cause instanceof Error ? cause.message : 'It failed.';

/**
 * Runs a script in a process of its own and gives back what it
 * returned. What its calls have done stays done if it then fails or is
 * stopped.
 */
export async function run_script(
	request: ScriptRequest,
): Promise<ScriptResult> {
	if (request.code.length > script_limits.code)
		return {
			ok: false,
			error: `A script is at most ${script_limits.code} characters.`,
			output: [],
		};

	const give_back = take_slot(request.owner);

	try {
		return await in_child(request);
	} finally {
		give_back();
	}
}

function in_child(request: ScriptRequest): Promise<ScriptResult> {
	const timeout_ms = request.timeout_ms ?? script_limits.timeout_ms;

	return new Promise((settle) => {
		const child = start_child();
		const allowed = new Set(request.functions);
		let calls = 0;
		let ended = false;

		const send = (message: FromParent) => {
			if (!ended) child.stdin.write(`${JSON.stringify(message)}\n`);
		};

		const end = (result: ScriptResult) => {
			if (ended) return;
			ended = true;
			clearTimeout(deadline);
			request.signal?.removeEventListener('abort', stopped);
			child.kill('SIGKILL');
			settle(result);
		};

		const fail = (error: string) =>
			end({ ok: false, error, output: [] });

		const stopped = () => fail('The script was stopped.');

		const deadline = setTimeout(
			() =>
				fail(
					`The script took longer than ${timeout_ms / 1000} seconds. What it had already done stays done.`,
				),
			timeout_ms,
		);

		const answer = async (
			id: number,
			name: string,
			input: JsonValue,
		) => {
			try {
				if (!allowed.has(name))
					throw new Error(`There is no function called ${name}.`);

				if (++calls > script_limits.calls)
					throw new Error(
						`A script may call at most ${script_limits.calls} functions.`,
					);

				send({
					type: 'answer',
					id,
					value: await request.call(name, input),
				});
			} catch (cause) {
				send({ type: 'answer', id, error: failure_text(cause) });
			}
		};

		on_messages(
			child,
			(message) => {
				if (ended) return;

				if (message.type === 'call')
					void answer(message.id, message.name, message.input ?? {});
				else if (message.error === undefined)
					end({
						ok: true,
						value: message.value ?? null,
						output: message.output,
					});
				else
					end({
						ok: false,
						error: message.error,
						output: message.output,
					});
			},
			fail,
		);

		// Writing to a process that has gone is not a failure of its own.
		child.stdin.on('error', () => {});
		child.on('error', () => fail('The script could not be started.'));
		child.on('close', () => fail('The script process ended.'));

		if (request.signal?.aborted) return stopped();
		request.signal?.addEventListener('abort', stopped);

		return send({
			type: 'start',
			code: request.code,
			functions: [...request.functions],
			timeout_ms,
			memory_bytes: script_limits.memory_bytes,
		});
	});
}
