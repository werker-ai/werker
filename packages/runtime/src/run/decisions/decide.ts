import { copyJson } from '@earendil-works/chord/json';
import { step_decide_result_limit } from '@werkerai/rules';
import * as v from 'valibot';
import {
	save_classifier_usage,
	workspace_classifier,
} from '../../classifier/classifier.ts';
import { redact_value } from '../../redact.ts';
import { within } from '../../classifier/within.ts';
import type { StepDecider } from '../../workflow/types.ts';
import type { RunScope } from '../scope.ts';

/** How long a decide question may take before the run just goes on. */
export const step_decide_timeout_ms = 10_000;

/** classify@1's answer to `step_decide_request`'s one question. */
const decide_answers = v.object({
	answer: v.object({ probability: v.number() }),
});

/**
 * Asks the workspace's classify@1 a workflow step's decide question. The
 * call's tokens and cost are added to the run's usage. Never throws:
 * no classifier, a failed or timed-out call, or an unusable answer
 * comes back as no answer, with why.
 */
export function step_decider(
	scope: Pick<
		RunScope,
		'db' | 'master_key' | 'workspace_id' | 'run_id'
	>,
	timeout_ms = step_decide_timeout_ms,
): StepDecider {
	const { db, master_key, workspace_id, run_id } = scope;

	return async (request) => {
		try {
			const source = await workspace_classifier(
				db,
				master_key,
				workspace_id,
			);

			if (!('call' in source))
				return { probability: null, why: source.unavailable };

			const result = await within(
				source.call(
					copyJson(redact_value(request, step_decide_result_limit)),
				),
				timeout_ms,
			);

			await save_classifier_usage(db, workspace_id, run_id, result);

			const answers = v.safeParse(decide_answers, result.answers);

			return answers.success
				? {
						probability: answers.output.answer.probability,
						why: null,
					}
				: { probability: null, why: 'no usable answer' };
		} catch (cause) {
			return {
				probability: null,
				why: cause instanceof Error ? cause.message : String(cause),
			};
		}
	};
}
