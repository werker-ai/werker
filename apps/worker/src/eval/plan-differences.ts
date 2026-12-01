import type { PlanReport } from '@werkerai/domain';
import type { EvalCase } from './cases.ts';

/** How a saved plan differs from what a case expects; empty when it matches. */
export function plan_differences(
	expected: NonNullable<EvalCase['plan']>,
	plan: PlanReport,
) {
	const differences: string[] = [];

	if (expected.schedule === null && plan.schedule)
		differences.push(
			`unexpected schedule every ${plan.schedule.every}`,
		);

	if (expected.schedule) {
		const schedule = plan.schedule;

		if (!schedule) differences.push('no schedule');

		for (const [field, value] of Object.entries(expected.schedule)) {
			const actual = new Map(Object.entries(schedule ?? {})).get(
				field,
			);

			if (schedule && actual !== value)
				differences.push(
					`schedule ${field} is ${actual}, not ${value}`,
				);
		}
	}

	for (const ability of expected.needs ?? []) {
		if (!plan.needs.some((need) => need.ability === ability))
			differences.push(`need ${ability} not listed`);
	}

	for (const part of expected.unsupported ?? []) {
		if (!plan.unsupported.some((item) => item.part === part))
			differences.push(`unsupported ${part} not listed`);
	}

	return differences;
}
