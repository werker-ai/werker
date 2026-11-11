import type { ClassifierContext } from '@earendil-works/pi-ai';
import type { CapabilityImplementation } from './capability-bindings.ts';
import { models_for } from './models.ts';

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
				const input = args as ClassifierContext;

				const result = await models.classify(model, {
					state: input.state,
					questions: input.questions,
				});

				if (result.stopReason !== 'stop') {
					throw new Error(
						`classify@1 failed: ${result.errorMessage ?? result.stopReason}`,
					);
				}

				return { answers: result.answers };
			};
		},
	};
}

/** Every classify@1 implementation, one per adapter with classifiers. */
export const classify_implementations: readonly CapabilityImplementation[] =
	[classify_through('typesafe'), classify_through('openai')];
