import type { RunEvent, RunStatus } from '@werkerai/domain';

export type StepState =
	| 'pending'
	| 'running'
	| 'done'
	| 'failed'
	| 'needs_input'
	| 'cancelled';

export type RunStep = {
	readonly index: number;
	readonly name: string;
	readonly instructions: string;
	readonly state: StepState;
	readonly output: string | null;
	readonly error: string | null;
};

export type RunPlan = {
	/** The generator is still writing the steps. */
	readonly generating: boolean;
	readonly steps: readonly RunStep[];
};

// Formats the worker writes (packages/runtime/src/workflow.ts).
// Step names may hold spaces; the first colon ends the name.
const planned_step = /^(\d+)\.\s+(.+?):\s*([\s\S]*)$/;
const step_change =
	/^step (\d+) "([^"]+)" (started|resumed|done|failed|needs input)(?::\s*([\s\S]*))?$/;
/** Step states a change names; `started` and `resumed` are running. */
const step_states: Record<string, StepState> = {
	done: 'done',
	failed: 'failed',
	'needs input': 'needs_input',
};

/**
 * A workflow run's steps and how far each got, from its events. Agent
 * runs have no `generated` or `step` events, so they get no steps.
 */
export function run_plan(
	events: readonly RunEvent[],
	status: RunStatus,
): RunPlan {
	const steps = new Map<
		number,
		{
			name: string;
			instructions: string;
			state: StepState;
			output: string | null;
			error: string | null;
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
			};
			steps.set(index, found);
		}
		return found;
	};

	for (const event of events) {
		if (event.kind === 'generated') {
			generating = false;
			// One step per numbered line; a line may wrap onto the next.
			let current: ReturnType<typeof step> | undefined;
			for (const line of event.text.split('\n')) {
				const match = planned_step.exec(line);
				if (match) {
					current = step(Number(match[1]), match[2]);
					current.instructions = match[3].trim();
				} else if (current && line.trim()) {
					current.instructions += `\n${line.trim()}`;
				}
			}
		} else if (event.kind === 'step') {
			const match = step_change.exec(event.text);
			if (!match) {
				// "generating workflow", or a generation failure.
				generating = event.text.startsWith('generating');
				continue;
			}
			const found = step(Number(match[1]), match[2]);
			const change = match[3];
			found.state = step_states[change] ?? 'running';
			// A step that starts again (after an answer) clears what it
			// asked; failing or asking records why.
			if (change === 'failed' || change === 'needs input')
				found.error = match[4] ?? null;
			else if (change === 'started') found.error = null;
		} else if (event.kind === 'step-output') {
			const split = event.text.indexOf(': ');
			if (split < 0) continue;
			const name = event.text.slice(0, split);
			const found = [...steps.values()].find((s) => s.name === name);
			if (found) found.output = event.text.slice(split + 2);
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
			.map(([index, found]) => ({ index, ...found })),
	};
}
