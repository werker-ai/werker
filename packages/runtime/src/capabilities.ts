import { copyJson } from '@earendil-works/chord';
import { defineExtension } from '@earendil-works/pi-durable';
import {
	map,
	num,
	obj,
	str,
	unknown,
} from '@earendil-works/pi-schema';
import type { Sandbox, Tool } from '@werkerai/connections';
import type { service_tools } from './service-tools.ts';
import { define_tool } from './tool.ts';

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
 * The tenant's bound capabilities as tools Code Mode scripts call as
 * `tools.<name>(args)`. Scripts see only the capability's name and
 * version; the binding decides which provider serves it. Each call
 * uses the run's tenant's key, inside the worker.
 */
export function capability_extension(
	tools: readonly Tool[],
	sandbox: Sandbox | null,
	services: ReturnType<typeof service_tools> = [],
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
				const value = await tool.run(copyJson(args));

				return {
					output: [{ type: 'text', text: JSON.stringify(value) }],
					structuredOutput: value,
				};
			},
		});
	});

	return defineExtension({
		name: 'werker-capabilities',
		tools: [
			...bound,
			...services,
			...(sandbox ? [shell_tool(sandbox)] : []),
		],
	});
}

/**
 * shell@1: runs a command with `sh -c` in the run's own sandbox, never
 * in the worker. Not replay-safe: after a crash mid-command the script
 * gets an interrupted result instead of the command running twice.
 */
function shell_tool(sandbox: Sandbox) {
	return define_tool({
		name: 'shell',
		description:
			"shell@1: run a shell command (sh -c) in this run's own sandbox, a Linux container with operator-configured network access. Files persist between calls for the whole run; the working directory is /work. Not every command exists in every image: check with `command -v` before relying on one, and for HTTP fall back to node's fetch or wget when curl is missing. Resolves to { stdout, stderr, exit_code }; a non-zero exit_code is a result, not an error.",
		parameters: obj({ command: str() }),
		structuredOutputSchema: obj({
			stdout: str(),
			stderr: str(),
			exit_code: num(),
		}),
		callers: ['tools'],
		execute: async (args, _api, context) => {
			const result = await sandbox.shell(
				args.command,
				context.abortSignal,
			);

			return {
				output: [
					{
						type: 'text',
						text: `exit ${result.exit_code}\n${result.stdout}${result.stderr ? `\nstderr:\n${result.stderr}` : ''}`,
					},
				],
				structuredOutput: result,
			};
		},
	});
}
