import type { JsonValue } from '@earendil-works/chord';
import {
	defineExtension,
	defineTool,
} from '@earendil-works/pi-durable';
import { map, obj, unknown } from '@earendil-works/pi-schema';
import type { Tool } from '@werkerai/connections';

/** Argument and result shapes of each capability Werker can bind. */
const shapes = {
	classify: {
		parameters: obj({
			state: map(unknown()),
			questions: map(unknown()),
		}),
		result: obj({ answers: map(unknown()) }),
	},
} as const;

/**
 * The tenant's bound capabilities as tools Code Mode scripts call as
 * `tools.<name>(args)`. Scripts see only the capability's name and
 * version; the binding decides which provider serves it. Each call
 * uses the run's tenant's key, inside the worker.
 */
export function capability_extension(tools: readonly Tool[]) {
	return defineExtension({
		name: 'werker-capabilities',
		tools: tools.map((tool) => {
			const shape = shapes[tool.name as keyof typeof shapes];
			if (!shape) {
				throw new Error(
					`No tool shape for ${tool.name}@${tool.version}`,
				);
			}
			return defineTool({
				name: tool.name,
				description: `${tool.name}@${tool.version}: ${tool.description}`,
				parameters: shape.parameters,
				structuredOutputSchema: shape.result,
				// Called from scripts, not offered to the model directly.
				callers: ['tools'],
				// A classification has no side effects; repeating it is safe.
				replay: 'safe',
				execute: async (args) => {
					// Capability results are plain JSON from the provider.
					const value = (await tool.run(args)) as JsonValue;
					return {
						output: [{ type: 'text', text: JSON.stringify(value) }],
						structuredOutput: value,
					};
				},
			});
		}),
	});
}
