import { toJsonSchema } from '@valibot/to-json-schema';
import type { ApiOperation } from '@werkerai/domain';
import { operations } from './index.ts';

/** Every operation with its input, for a client that has to choose one. */
export const operation_catalog = (): ApiOperation[] =>
	operations.map(({ name, kind, summary, input }) => ({
		name,
		kind,
		summary,
		// What a client sends: trimming has no JSON Schema.
		input: toJsonSchema(input, {
			typeMode: 'input',
			errorMode: 'ignore',
		}),
	}));
