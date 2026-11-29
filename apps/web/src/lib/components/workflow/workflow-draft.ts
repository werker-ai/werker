/**
 * A saved workflow as the editor holds it while it is being changed,
 * and the rules that do not need the page: what the draft starts as,
 * whether it differs from what is saved, adding, moving and removing
 * a step, and what is saved.
 */

import type { StepDecide, Workflow } from '@werkerai/domain';

export type DraftStep = {
	/** Tells steps apart while editing; never saved. */
	key: string;
	name: string;
	agent_id: string;
	instructions: string;
	/** Jobs at once when it runs once per listed item; null for once. */
	for_each: number | null;
	/** The question asked once it is done; null for none. */
	decide: DraftDecide | null;
};

/** A decide question as the builder edits it. */
export type DraftDecide = {
	-readonly [key in keyof StepDecide]: StepDecide[key];
};

export type WorkflowDraft = {
	name: string;
	description: string;
	steps: DraftStep[];
};

/** The part of a workflow the editor changes, saved or draft. */
type Editable = {
	readonly name: string;
	readonly description: string;
	readonly steps: readonly {
		readonly name: string;
		readonly agent_id: string;
		readonly instructions: string;
		readonly for_each?: number | null | undefined;
		readonly decide?: StepDecide | null | undefined;
	}[];
};

export function draft_from_saved(saved: Workflow): WorkflowDraft {
	return {
		name: saved.name,
		description: saved.description,
		steps: saved.steps.map((step) => ({
			key: crypto.randomUUID(),
			name: step.name,
			agent_id: step.agent_id,
			instructions: step.instructions,
			for_each: step.for_each ?? null,
			decide: step.decide ? { ...step.decide } : null,
		})),
	};
}

const comparable = (value: Editable) =>
	JSON.stringify([
		value.name,
		value.description,
		value.steps.map((step) => [
			step.name,
			step.agent_id,
			step.instructions,
			step.for_each ?? null,
			// Field by field: a saved question's keys come back from the
			// database in its own order.
			step.decide
				? [
						step.decide.question,
						step.decide.if_true,
						step.decide.if_false,
						step.decide.on_yes,
						step.decide.on_no,
					]
				: null,
		]),
	]);

/** Whether the draft differs from the saved workflow. */
export function draft_changed(
	draft: WorkflowDraft,
	saved: Workflow,
): boolean {
	return comparable(draft) !== comparable(saved);
}

/** A new step for an agent: named after it, with nothing asked yet. */
export function step_for(agent: {
	readonly id: string;
	readonly name: string;
}): DraftStep {
	return {
		key: crypto.randomUUID(),
		name: agent.name,
		agent_id: agent.id,
		instructions: '',
		for_each: null,
		decide: null,
	};
}

/**
 * The steps with the one at `from` moved to `to`. Unchanged when
 * either is not a step's place.
 */
export function move_step(
	steps: DraftStep[],
	from: number,
	to: number,
): DraftStep[] {
	const within = (index: number) =>
		index >= 0 && index < steps.length;

	if (!within(from) || !within(to)) return steps;
	const moved = steps.toSpliced(from, 1);

	return moved.toSpliced(to, 0, steps[from]!);
}

/** The steps without the one at `index`. */
export function remove_step(
	steps: DraftStep[],
	index: number,
): DraftStep[] {
	return index < 0 ? steps : steps.toSpliced(index, 1);
}

/** What saving the draft sends: the steps without their keys. */
export function save_payload(
	workflow_id: string,
	draft: WorkflowDraft,
) {
	return {
		workflow_id,
		name: draft.name,
		description: draft.description,
		steps: draft.steps.map(
			({ name, agent_id, instructions, for_each, decide }) => ({
				name,
				agent_id,
				instructions,
				for_each,
				decide,
			}),
		),
	};
}

/** A new decide question: nothing asked yet, going on unless told. */
export function new_decide(): DraftDecide {
	return {
		question: '',
		if_true: '',
		if_false: '',
		on_yes: 'go_on',
		on_no: 'stop',
	};
}
