import { copyJson } from '@earendil-works/chord';
import {
	metered_classifier,
	open_secret,
	secret_context,
	type ClassifyUsage,
} from '@werkerai/connections';
import { list_capability_bindings, type Db } from '@werkerai/db';
import type {
	JsonValue,
	ScoreEvidence,
	ScoreVerdict,
} from '@werkerai/domain';
import {
	score_evidence_limits,
	score_questions,
	score_verdict,
} from '@werkerai/rules';
import * as v from 'valibot';
import { redact_value } from '../redact.ts';

/** Answers a score's question about a run from its evidence. */
export type Judge = (
	question: string,
	evidence: ScoreEvidence,
) => Promise<ScoreVerdict>;

/** A tenant's judge, or why it has none. */
export type JudgeSource = { judge: Judge } | { unavailable: string };

/** A classify@1 call that says which model answered and what it spent. */
export type ClassifierCall = (args: JsonValue) => Promise<{
	answers: JsonValue;
	model: string;
	usage: ClassifyUsage | null;
}>;

/** A reason question's answer; one of another shape is no reason. */
const reason_answer = v.fallback(
	v.optional(v.object({ choice: v.string() })),
	undefined,
);

/**
 * classify@1's answers to `score_questions`, as far as a verdict needs
 * them: the bool question's probability and the reason questions'
 * labels. Anything else in the answers is ignored.
 */
const classifier_answers = v.object({
	verdict: v.object({ probability: v.number() }),
	reason_if_yes: reason_answer,
	reason_if_no: reason_answer,
});

/** No string in the evidence is longer than this, so redaction cuts nothing. */
const longest_text = Math.max(
	...Object.values(score_evidence_limits),
);

/**
 * A judge that asks classify@1. Every text in the evidence is redacted
 * before it leaves the worker (`redact_value`: credential-shaped
 * strings, and the values of keys named like a credential). An answer
 * without a usable verdict is `not_scored`, never a fail.
 */
export function classify_judge(call: ClassifierCall): Judge {
	return async (question, evidence) => {
		// Copied to plain JSON: the redacted value is read-only.
		const result = await call(
			copyJson({
				state: redact_value(evidence, longest_text),
				questions: score_questions(
					question,
					evidence.turn !== undefined,
					evidence.trace !== undefined,
				),
			}),
		);

		const spent = {
			judge: `classify@1 ${result.model}`,
			input_tokens: result.usage?.input_tokens ?? null,
			output_tokens: result.usage?.output_tokens ?? null,
			cost_usd: result.usage?.cost_usd ?? null,
		};

		const answers = v.safeParse(classifier_answers, result.answers);

		const parsed = answers.success
			? score_verdict({
					probability: answers.output.verdict.probability,
					if_yes: answers.output.reason_if_yes?.choice,
					if_no: answers.output.reason_if_no?.choice,
				})
			: null;

		return parsed
			? { ...parsed, ...spent }
			: {
					status: 'not_scored',
					reason: 'Not scored: the judge gave no usable verdict.',
					...spent,
				};
	};
}

/**
 * The tenant's judge: its classify@1 binding, called with the bound
 * connection's own key, opened here for this call only. Unavailable
 * when classify@1 is not bound, or its connection cannot serve it.
 */
export async function tenant_judge(
	db: Db,
	master_key: Buffer,
	tenant_id: string,
): Promise<JudgeSource> {
	const binding = (
		await list_capability_bindings(db, tenant_id)
	).find(
		(bound) => bound.name === 'classify' && bound.version === '1',
	);

	if (!binding) {
		return {
			unavailable:
				'Not scored: no judge available (classify@1 is not bound for this tenant).',
		};
	}

	try {
		const connection = {
			id: binding.connection_id,
			adapter: binding.adapter,
		};

		return {
			judge: classify_judge(
				metered_classifier({
					connection: binding.base_url
						? { ...connection, base_url: binding.base_url }
						: connection,
					secret:
						binding.secret_id && binding.sealed
							? open_secret(
									master_key,
									binding.sealed,
									secret_context(tenant_id, binding.secret_id),
								)
							: undefined,
					model_id: binding.model_id,
				}),
			),
		};
	} catch (cause) {
		return {
			unavailable: `Not scored: no judge available (${cause instanceof Error ? cause.message : String(cause)}).`,
		};
	}
}
