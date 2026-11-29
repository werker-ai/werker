import type { RunEvent, RunStatus } from '@werkerai/domain';

export type StepState =
	| 'pending'
	| 'running'
	| 'done'
	| 'failed'
	| 'needs_input'
	| 'cancelled'
	| 'skipped';

export type RunStep = {
	readonly index: number;
	readonly name: string;
	readonly instructions: string;
	readonly state: StepState;
	readonly output: string | null;
	readonly error: string | null;
	/** Which way its decide question went and why; null for none. */
	readonly decision: string | null;
};

export type RunPlan = {
	/** The generator is still writing the steps. */
	readonly generating: boolean;
	readonly steps: readonly RunStep[];
};

type StepEvent = Extract<
	NonNullable<RunEvent['data']>,
	{ type: 'step' }
>;

/**
 * A step as one of its events leaves it. A decision leaves the step
 * done and says which way it went; a step that starts again (after an
 * answer) clears what it asked; failing, asking or being skipped
 * records why.
 */
function step_changed(
	found: {
		state: StepState;
		error: string | null;
		decision: string | null;
	},
	data: StepEvent,
) {
	if (data.change === 'decided') {
		found.decision = data.reason ?? null;

		return;
	}

	const running =
		data.change === 'started' || data.change === 'resumed';

	found.state = running ? 'running' : data.change;

	if (
		data.change === 'failed' ||
		data.change === 'needs_input' ||
		data.change === 'skipped'
	)
		found.error = data.reason ?? null;
	else if (data.change === 'started') found.error = null;
}

/**
 * A workflow run's steps and how far each got, from what its events
 * say they are about (`RunEvent.data`); the text is never parsed.
 * Agent runs have no workflow events, so they get no steps.
 */
export function run_plan(
	events: readonly RunEvent[],
	status: RunStatus,
): RunPlan {
	// Keyed by the step's 0-based index.
	const steps = new Map<
		number,
		{
			name: string;
			instructions: string;
			state: StepState;
			output: string | null;
			error: string | null;
			decision: string | null;
		}
	>();

	let generating = false;

	const step = (index: number, name: string) => {
		let found = steps.get(index);

		if (!found) {
			found = {
				name,
				instructions: '',
				state: 'pending',
				output: null,
				error: null,
				decision: null,
			};
			steps.set(index, found);
		}

		return found;
	};

	for (const { data } of events) {
		if (!data) continue;

		if (data.type === 'generating') {
			generating = true;
		} else if (data.type === 'generated') {
			generating = false;

			for (const [index, planned] of data.steps.entries())
				step(index, planned.name).instructions = planned.instructions;
		} else if (data.type === 'step') {
			step_changed(step(data.index, data.name), data);
		} else if (data.type === 'step_output') {
			step(data.index, data.name).output = data.summary;
		}
	}

	// A finished run leaves nothing running.
	if (
		status === 'done' ||
		status === 'failed' ||
		status === 'cancelled'
	) {
		generating = false;

		for (const found of steps.values())
			if (
				found.state === 'running' ||
				(status === 'cancelled' && found.state === 'needs_input')
			) {
				found.state = status;

				if (status === 'cancelled') found.error = null;
			}
	}

	return {
		generating,
		steps: [...steps.entries()]
			.sort(([a], [b]) => a - b)
			// Shown numbered from 1.
			.map(([index, found]) => ({ index: index + 1, ...found })),
	};
}

/**
 * What the run's generated plan asked of the platform (its schedule,
 * needs and unsupported parts) and the saved item it belongs to, from
 * the latest plan event; null when the run has none.
 */
export function plan_report(events: readonly RunEvent[]) {
	for (const { data } of events.toReversed()) {
		if (data?.type === 'plan') return data;
	}

	return null;
}
