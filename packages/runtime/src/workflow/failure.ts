import type { Context } from '@earendil-works/chord/context';
import type {
	Conversation,
	SettledSubmissionRecord,
} from '@earendil-works/pi-durable';
import * as v from 'valibot';
import type { WorkflowDependencies } from './types.ts';

const a_string = v.string();

/**
 * Why a model run ended without an answer: its reason, and the
 * provider's error text when there is one (`model_error`).
 */
export function failure_reason(settled: {
	status: string;
	reason?: unknown;
	detail?: unknown;
}) {
	let reason = settled.status;

	if (v.is(a_string, settled.reason) && settled.reason)
		reason = settled.reason;
	else if (settled.reason) reason = JSON.stringify(settled.reason);

	if (settled.detail === undefined || settled.detail === null)
		return reason;

	const detail = v.is(a_string, settled.detail)
		? settled.detail
		: JSON.stringify(settled.detail);

	return `${reason}: ${detail}`;
}

/**
 * Why a generator's run ended with nothing saved: the model call's
 * failure, or what the generator answered instead (`nothing` when it
 * said nothing).
 */
export async function why_not_written(
	{ answer_of }: Pick<WorkflowDependencies, 'answer_of'>,
	generator: Conversation,
	settled: SettledSubmissionRecord,
	context: Context,
	nothing: string,
) {
	if (settled.status !== 'done' || settled.type !== 'input')
		return failure_reason(settled);

	const page = await generator.entries(
		{ minEntryId: settled.answer, maxEntryId: settled.answer },
		1,
		undefined,
		context,
	);

	const said = page.items[0] ? answer_of(page.items[0]) : '';

	return said || nothing;
}
