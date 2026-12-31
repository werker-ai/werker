import { copyJson } from '@earendil-works/chord/json';
import { defineExtension } from '@earendil-works/pi-durable';
import {
	map,
	num,
	obj,
	str,
	unknown,
} from '@earendil-works/pi-schema';
import type { BoundCapability, Sandbox } from '@werkerai/connections';
import { classify_rows_tool } from './classify-rows.ts';
import type { service_tools } from './service-tools.ts';
import { define_tool } from './define.ts';
import { tool_usage } from './usage.ts';

/** Argument and result shapes of each capability Werker can bind. */
const shape_for = new Map(
	Object.entries({
		classify: {
			name: 'classify' as const,
			parameters: obj({
				state: map(unknown()),
				questions: map(unknown()),
			}),
			result: obj({ answers: map(unknown()) }),
		},
	}),
);

/**
 * The workspace's bound capabilities as tools Code Mode scripts call as
 * `tools.<name>(args)`. Scripts see only the capability's name and
 * version; the binding decides which provider serves it. Each call
 * uses the run's workspace's key, inside the worker.
 */
export function capability_extension(
	tools: readonly BoundCapability[],
	sandbox: Sandbox | null,
	services: ReturnType<typeof service_tools> = [],
	on_shell?: (ran: ShellRan) => void,
) {
	const bound = tools.map((tool) => {
		const shape = shape_for.get(tool.name);

		if (!shape) {
			throw new Error(
				`No tool shape for ${tool.name}@${tool.version}`,
			);
		}

		return define_tool({
			name: shape.name,
			description: `${tool.name}@${tool.version}: ${tool.description}`,
			parameters: shape.parameters,
			structuredOutputSchema: shape.result,
			// Called from scripts, not offered to the model directly.
			callers: ['tools'],
			// A classification has no side effects; repeating it is safe.
			replay: 'safe',
			execute: async (args) => {
				// The schema above leaves values open; tools take plain JSON.
				const { value, usage } = await tool.metered(copyJson(args));

				const result = {
					output: [
						{ type: 'text' as const, text: JSON.stringify(value) },
					],
					structuredOutput: value,
				};

				// Counted under the tool's name in the run's usage;
				// `usage_rows` puts it on the bound model.
				return usage
					? { ...result, usage: tool_usage(usage) }
					: result;
			},
		});
	});

	// classify@1 is also offered over many rows at once.
	const rows = tools.flatMap((tool) =>
		tool.name === 'classify' ? [classify_rows_tool(tool)] : [],
	);

	return defineExtension({
		name: 'werker-capabilities',
		tools: [
			...bound,
			...rows,
			...services,
			...(sandbox ? [shell_tool(sandbox, on_shell)] : []),
		],
	});
}

/** One shell command a run made, for the audit log. */
export type ShellRan = {
	command: string;
	/** Null when the command was cut off before it returned. */
	exit_code: number | null;
	duration_ms: number;
};

/**
 * shell@1: runs a command with `sh -c` in the run's own sandbox, never
 * in the worker. Not replay-safe: after a crash mid-command the script
 * gets an interrupted result instead of the command running twice.
 */
function shell_tool(
	sandbox: Sandbox,
	on_shell?: (ran: ShellRan) => void,
) {
	return define_tool({
		name: 'shell',
		description:
			"shell@1: run a shell command (sh -c) in this run's own sandbox, a Linux container with operator-configured network access. Files persist between calls for the whole run; the working directory is /work. Not every command exists in every image: check with `command -v` before relying on one, and for HTTP fall back to node's fetch or wget when curl is missing. Write a command of several lines, or one with quotes or backslashes, as a String.raw template literal so that nothing in it needs escaping: tools.shell({ command: String.raw`...` }); inside it only a backtick or a dollar sign followed by an opening brace still needs care. A script that fails with a SyntaxError ran nothing: correct the script and run it again. Resolves to { stdout, stderr, exit_code }; a non-zero exit_code is a result, not an error.",
		parameters: obj({ command: str() }),
		structuredOutputSchema: obj({
			stdout: str(),
			stderr: str(),
			exit_code: num(),
		}),
		callers: ['tools'],
		execute: async (args, _api, context) => {
			const started = Date.now();
			let exit_code: number | null = null;

			try {
				const result = await sandbox.shell(
					args.command,
					context.abortSignal,
				);

				exit_code = result.exit_code;

				return {
					output: [
						{
							type: 'text',
							text: `exit ${result.exit_code}\n${result.stdout}${result.stderr ? `\nstderr:\n${result.stderr}` : ''}`,
						},
					],
					structuredOutput: result,
				};
			} finally {
				on_shell?.({
					command: args.command,
					exit_code,
					duration_ms: Date.now() - started,
				});
			}
		},
	});
}
