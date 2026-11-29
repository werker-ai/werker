import { copyJson } from '@earendil-works/chord';
import type { ClassifyUsage } from '@werkerai/connections';
import { read_listening_turn, save_run_usage } from '@werkerai/db';
import {
	listen_gate_request,
	listen_gate_skips,
} from '@werkerai/rules';
import * as v from 'valibot';
import { tenant_classifier } from '../classifier.ts';
import { redact_value } from '../redact.ts';
import { within } from '../within.ts';
import { log } from './events.ts';
import type { RunScope } from './scope.ts';

/** How long the read-along check may take before the turn just runs. */
export const listen_gate_timeout_ms = 10_000;

/** Longest text the check sends; the message is cut to this. */
const listen_gate_text = 4000;

/**
 * The read-along check for a listening turn, before anything else is
 * set up: whether the message is clearly not this member's, so the
 * turn can end quiet with no model turn. Null when the run is not a
 * listening turn, classify@1 is not bound, or the call fails or times
 * out: the turn then runs as before, never lost to an error. The
 * call's tokens and cost are saved on this run.
 */
export async function listen_gate(
	scope: Pick<RunScope, 'db' | 'master_key' | 'tenant_id' | 'run_id'>,
	timeout_ms = listen_gate_timeout_ms,
): Promise<{ skip: boolean; about_member: number } | null> {
	const { db, master_key, tenant_id, run_id } = scope;

	try {
		const turn = await read_listening_turn(db, tenant_id, run_id);

		if (!turn) return null;

		const source = await tenant_classifier(db, master_key, tenant_id);

		if (!('call' in source)) return null;

		const result = await within(
			source.call(
				copyJson(
					redact_value(listen_gate_request(turn), listen_gate_text),
				),
			),
			timeout_ms,
		);

		await save_usage(scope, result.model, result.usage);

		const answers = v.safeParse(gate_answers, result.answers);

		if (!answers.success) return null;

		const about_member = answers.output.about_member.probability;

		return {
			skip: listen_gate_skips({ about_member }),
			about_member,
		};
	} catch (cause) {
		log(run_id, `read-along check failed: ${String(cause)}`);

		return null;
	}
}

/** classify@1's answer to the check's question that decides it. */
const gate_answers = v.object({
	about_member: v.object({ probability: v.number() }),
});

/**
 * The check's spend on the run's usage, under the classifier's model.
 * A turn that then runs and itself calls classify@1 replaces this row
 * with its own total.
 */
function save_usage(
	{
		db,
		tenant_id,
		run_id,
	}: Pick<RunScope, 'db' | 'tenant_id' | 'run_id'>,
	model: string,
	usage: ClassifyUsage | null,
) {
	if (!usage) return Promise.resolve();

	return save_run_usage(db, tenant_id, run_id, [
		{
			model,
			input_tokens: usage.input_tokens,
			output_tokens: usage.output_tokens,
			cache_read_tokens: 0,
			cache_write_tokens: 0,
			cost: usage.cost_usd,
		},
	]);
}
