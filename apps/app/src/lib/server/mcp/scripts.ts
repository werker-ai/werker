import type { KeyScope } from '#lib/server/api/api.js';
import {
	find_operation,
	operation_catalog,
	OperationError,
	operations,
	type OperationKind,
} from '@werkerai/core';
import type { JsonValue } from '@werkerai/domain';
import {
	run_script,
	script_declaration,
	script_limits,
	script_name,
	ScriptsBusy,
} from '@werkerai/scripts';

/** The most functions whose types one answer gives. */
const most_declared = 15;

/** Every function in a line each, or the types of those that match. */
export function describe_functions(query: string | undefined) {
	const words = (query ?? '')
		.toLowerCase()
		.split(/\s+/)
		.filter(Boolean);

	if (!words.length)
		return operations
			.map(
				({ name, kind, summary }) =>
					`${script_name(name)} (${kind}): ${summary}`,
			)
			.join('\n');

	const found = operation_catalog().filter((operation) =>
		words.every((word) =>
			`${operation.name} ${script_name(operation.name)} ${operation.summary}`
				.toLowerCase()
				.includes(word),
		),
	);

	if (!found.length)
		return 'No function matches. Leave the query out to list them all.';

	return [
		'declare const tools: {',
		...found.slice(0, most_declared).map(script_declaration),
		'};',
		...(found.length > most_declared
			? [`// ${found.length - most_declared} more match.`]
			: []),
	].join('\n');
}

/** The kinds of operation each tool's scripts may call. */
const allowed_kinds = {
	read: ['read'],
	write: ['read', 'write', 'answer'],
} as const satisfies Record<string, readonly OperationKind[]>;

export type ScriptTool = keyof typeof allowed_kinds;

/** Cut to what an assistant should have to read. */
function shortened(text: string) {
	return text.length > script_limits.result
		? `${text.slice(0, script_limits.result)}\n… cut short: the script gave back ${text.length} characters. Return less.`
		: text;
}

/** Runs an operation a script called; it checks key, role and input. */
async function call_operation(
	scope: KeyScope,
	name: string,
	input: JsonValue,
): Promise<JsonValue> {
	const operation = find_operation(name);

	if (!operation) throw new Error(`There is no ${name}.`);

	try {
		const result = await operation.call(scope, input);

		// As it reaches the script: dates as text, and so on.
		return JSON.parse(JSON.stringify(result ?? null));
	} catch (failure) {
		if (
			failure instanceof OperationError ||
			failure instanceof TypeError
		)
			throw failure;

		// Werker's own failure: the script is not told how.
		console.error(`mcp ${name} failed:`, failure);
		throw new Error('Werker could not do that. Try again.');
	}
}

/** Runs an assistant's script, and what it answers with. */
export async function run_assistant_script(
	scope: KeyScope,
	tool: ScriptTool,
	code: string,
	signal: AbortSignal | undefined,
) {
	const kinds: readonly OperationKind[] = allowed_kinds[tool];

	try {
		const result = await run_script({
			code,
			owner: scope.caller.user_id,
			functions: operations
				.filter(({ kind }) => kinds.includes(kind))
				.map(({ name }) => name),
			call: (name, input) => call_operation(scope, name, input),
			signal,
		});

		const said = result.output.length
			? { output: result.output }
			: {};

		return {
			failed: !result.ok,
			text: shortened(
				JSON.stringify(
					result.ok
						? { result: result.value, ...said }
						: { error: result.error, ...said },
					null,
					1,
				),
			),
		};
	} catch (failure) {
		if (failure instanceof ScriptsBusy)
			return { failed: true, text: failure.message };
		throw failure;
	}
}
