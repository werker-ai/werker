import * as v from 'valibot';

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
