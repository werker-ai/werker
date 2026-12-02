import { metrics_copy as copy } from '#lib/messaging.js';
import { money, number_crunch } from '#lib/observability/format.js';
import type { CostRow, CostSums } from '@werkerai/domain';

/** Sandbox time as "738 s"; null with none. */
export const seconds = (sums: Pick<CostSums, 'sandbox_seconds'>) =>
	sums.sandbox_seconds > 0
		? copy.seconds(number_crunch(Math.round(sums.sandbox_seconds)))
		: null;

/** Service calls as "39 calls"; null with none. */
export const calls = (sums: Pick<CostSums, 'service_calls'>) =>
	sums.service_calls > 0 ? copy.calls(sums.service_calls) : null;

/** Whether every part of a cost had a price. */
export const priced = (
	sums: Pick<CostSums, 'sandbox_complete' | 'service_complete'>,
) => sums.sandbox_complete && sums.service_complete;

/**
 * One part of a cost as text: its money; the amount with "no price
 * set" when none of it was priced; its money marked `*` when only
 * some was.
 */
export function part_text(
	cost: number,
	complete: boolean,
	amount: string | null,
) {
	if (complete) return money(cost);

	return cost > 0
		? `${money(cost)}*`
		: `${amount ?? money(0)} · ${copy.no_price}`;
}

/**
 * A cost row's name: "Deleted factory" for a factory that no longer
 * exists (its costs stay), else the name it has or the start of its ID.
 */
export const row_name = (
	row: Pick<CostRow, 'kind' | 'name' | 'missing'>,
) =>
	row.missing && row.kind === 'factory'
		? copy.deleted_factory
		: row.name;
