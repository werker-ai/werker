import type { WorkBrief } from '@werkerai/domain';
import { work_brief } from '@werkerai/rules';
import type { Shaped } from '../types.ts';

/**
 * What done means and what was assumed, as they are kept with the
 * saved work: the brief the person approved, when there is one;
 * otherwise what the generator gave with the work it saved.
 */
export function saved_brief(
	shaped: Shaped | undefined,
	given: {
		done?: readonly string[] | undefined;
		assumed?: readonly string[] | undefined;
	},
): WorkBrief {
	const approved = shaped?.shaping;

	if (approved?.decision === 'approved' && approved.brief)
		return work_brief(approved.brief);

	return work_brief({
		done: given.done ?? [],
		assumed: given.assumed ?? [],
	});
}
