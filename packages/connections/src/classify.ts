import type { JsonValue } from '@werkerai/domain';
import * as v from 'valibot';
import type { CapabilityImplementation } from './capability-bindings.ts';
import { models_for } from './models.ts';

const json: v.GenericSchema<JsonValue> = v.lazy(() =>
	v.union([
		v.null(),
		v.boolean(),
		v.number(),
		v.string(),
		v.array(json),
		v.record(v.string(), json),
	]),
);

const json_object = v.record(v.string(), json);

/** classify@1's arguments, as its description states them. */
const classify_args = v.object({
	state: json_object,
	questions: v.record(
		v.string(),
		v.variant('type', [
			v.object({
				type: v.literal('choice'),
				instructions: v.string(),
				criteria: v.record(v.string(), v.string()),
			}),
			v.object({
				type: v.literal('score'),
				instructions: v.string(),
				criteria: v.array(v.string()),
			}),
			v.object({
				type: v.literal('bool'),
				instructions: v.string(),
				criteria: v.object({ true: v.string(), false: v.string() }),
			}),
		]),
	),
});

/**
 * classify@1: label `state` against `questions` (choice, score or
 * bool), returning `{ answers }`. The contract is Werker's; the bound
 * connection and model decide which provider answers.
 */
function classify_through(adapter: string): CapabilityImplementation {
	return {
		name: 'classify',
		version: '1',
		adapter,
		description:
			'Classify `state` (a JSON object) against `questions`. Each question is { type: "choice", instructions, criteria: { <label>: <meaning> } }, { type: "score", instructions, criteria: [<lowest>, ..., <highest>] } or { type: "bool", instructions, criteria: { true: <meaning>, false: <meaning> } }. Resolves to { answers: { <question id>: ... } }.',
		create: ({ connection, secret, model_id }) => {
			if (!secret)
				throw new Error('classify@1: connection has no key');

			if (!model_id) throw new Error('classify@1: no model bound');

			const models = models_for({
				adapter: connection.adapter,
				base_url: connection.base_url ?? null,
				key: secret,
			});

			const model = models.getModelOfType(
				'classifier',
				connection.adapter,
				model_id,
			);

			if (!model) {
				throw new Error(
					`classify@1: ${connection.adapter} has no classifier ${model_id}`,
				);
			}

			return async (args) => {
				const input = v.parse(classify_args, args);

				const result = await models.classify(model, {
					state: input.state,
					questions: input.questions,
				});

				if (result.stopReason !== 'stop') {
					throw new Error(
						`classify@1 failed: ${result.errorMessage ?? result.stopReason}`,
					);
				}

				// The provider's answers, checked to be plain JSON.
				return { answers: v.parse(json_object, result.answers) };
			};
		},
	};
}

/** Every classify@1 implementation, one per adapter with classifiers. */
export const classify_implementations: readonly CapabilityImplementation[] =
	[classify_through('typesafe'), classify_through('openai')];
