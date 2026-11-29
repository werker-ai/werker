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

/** A JSON object, checked to hold only plain JSON. */
export const json_object = v.record(v.string(), json);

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

/** What a classifier call spent, when the provider reports it. */
export type ClassifyUsage = {
	input_tokens: number;
	output_tokens: number;
	/** US dollars at the provider catalog's prices. */
	cost_usd: number;
};

type ClassifyContext = Parameters<
	CapabilityImplementation['create']
>[0];

/**
 * One connection's classifier as a call: the answers, checked to be
 * plain JSON, with the model that answered and what the call spent.
 * Throws when the connection has no key, no model is bound, or its
 * adapter has no such classifier.
 */
function classifier({
	connection,
	secret,
	model_id,
}: ClassifyContext) {
	if (!secret) throw new Error('classify@1: connection has no key');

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

	return async (args: JsonValue) => {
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

		const usage: ClassifyUsage | null = result.usage
			? {
					input_tokens: result.usage.input,
					output_tokens: result.usage.output,
					cost_usd: result.usage.cost.total,
				}
			: null;

		return {
			// The provider's answers, checked to be plain JSON.
			answers: v.parse(json_object, result.answers),
			model: `${result.provider}/${result.model}`,
			usage,
		};
	};
}

/**
 * classify@1 for a caller that accounts for what it spends (the
 * scores judge): the same call a bound tool makes, also returning the
 * model that answered and the call's tokens and cost. Throws for an
 * adapter without a classify@1 implementation.
 */
export function metered_classifier(context: ClassifyContext) {
	if (
		!classify_implementations.some(
			(implementation) =>
				implementation.adapter === context.connection.adapter,
		)
	) {
		throw new Error(
			`classify@1: no implementation for adapter ${context.connection.adapter}`,
		);
	}

	return classifier(context);
}

/**
 * classify@1: label `state` against `questions` (choice, score or
 * bool), returning `{ answers }` and what the call spent. The
 * contract is Werker's; the bound connection and model decide which
 * provider answers.
 */
function classify_through(adapter: string): CapabilityImplementation {
	return {
		name: 'classify',
		version: '1',
		adapter,
		description:
			'Classify `state` (a JSON object) against `questions`. Each question is { type: "choice", instructions, criteria: { <label>: <meaning> } }, { type: "score", instructions, criteria: [<lowest>, ..., <highest>] } or { type: "bool", instructions, criteria: { true: <meaning>, false: <meaning> } }. Resolves to { answers: { <question id>: ... } }.',
		create: (context) => {
			const call = classifier(context);

			return async (args) => {
				const { answers, usage } = await call(args);

				return { value: { answers }, usage };
			};
		},
	};
}

/** Every classify@1 implementation, one per adapter with classifiers. */
export const classify_implementations: readonly CapabilityImplementation[] =
	[
		classify_through('typesafe'),
		classify_through('openai'),
		// Decision models through /api/v1/systemone, priced per input token.
		classify_through('openrouter'),
	];
