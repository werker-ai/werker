import type { RunInterventions, StepAccount } from '@werkerai/domain';

/** The parts of an account, in the order they are shown. */
export const account_parts = [
	'checked',
	'assumed',
	'worked_around',
] as const;

/**
 * The accounts of a run's steps as one, in step order with each line
 * once: what the run page shows under the result. Null when no step
 * gave one.
 */
export function run_account(
	steps: readonly { readonly account: StepAccount | null }[],
): StepAccount | null {
	const part = (key: keyof StepAccount) => [
		...new Set(steps.flatMap((step) => step.account?.[key] ?? [])),
	];

	const account = {
		checked: part('checked'),
		assumed: part('assumed'),
		worked_around: part('worked_around'),
	};

	return account_parts.some((key) => account[key].length > 0)
		? account
		: null;
}

/** The kinds of intervention, in the order they are shown. */
export const intervention_parts = [
	'answers',
	'stops',
	'reruns',
] as const;

/** How many times a person stepped in on a run. */
export const intervention_count = (interventions: RunInterventions) =>
	interventions.answers + interventions.stops + interventions.reruns;
