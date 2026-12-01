import type { Workflow } from '@werkerai/domain';
import { expect, test } from 'vitest';
import {
	draft_changed,
	draft_from_saved,
	move_step,
	new_decide,
	remove_step,
	save_payload,
	step_for,
} from './workflow-draft.ts';

const saved: Workflow = {
	id: 'workflow-1',
	name: 'Weekly report',
	description: 'Collect the numbers and write them up',
	steps: [
		{
			name: 'Collect',
			instructions: 'Read the sales sheet',
			agent_id: 'agent-a',
			agent_name: 'Analyst',
		},
		{
			name: 'Write',
			instructions: 'Summarise the numbers',
			agent_id: 'agent-b',
			agent_name: 'Writer',
		},
		{
			name: 'Send',
			instructions: 'Post the summary',
			agent_id: 'agent-a',
			agent_name: 'Analyst',
		},
	],
	source_run_id: null,
	created_at: '2026-11-20T10:00:00Z',
	updated_at: '2026-11-20T10:00:00Z',
};

const names = (steps: readonly { name: string }[]) =>
	steps.map((step) => step.name);

test('a draft starts as the saved workflow, each step with its own key', () => {
	const draft = draft_from_saved(saved);

	expect(draft.name).toBe('Weekly report');
	expect(draft.description).toBe(
		'Collect the numbers and write them up',
	);
	expect(
		draft.steps.map(({ name, agent_id, instructions }) => ({
			name,
			agent_id,
			instructions,
		})),
	).toEqual(
		saved.steps.map(({ name, agent_id, instructions }) => ({
			name,
			agent_id,
			instructions,
		})),
	);
	expect(new Set(draft.steps.map((step) => step.key)).size).toBe(3);
	expect(draft_changed(draft, saved)).toBe(false);
});

test('any edit to the name, description or a step makes the draft changed', () => {
	const changes: ((
		draft: ReturnType<typeof draft_from_saved>,
	) => void)[] = [
		(draft) => (draft.name = 'Monthly report'),
		(draft) => (draft.description = ''),
		(draft) => (draft.steps[0]!.name = 'Gather'),
		(draft) => (draft.steps[1]!.agent_id = 'agent-c'),
		(draft) => (draft.steps[2]!.instructions = 'Email it'),
		(draft) => draft.steps.push(step_for({ id: 'a', name: 'A' })),
		(draft) => (draft.steps = move_step(draft.steps, 0, 1)),
		(draft) => (draft.steps = remove_step(draft.steps, 2)),
		(draft) => (draft.steps[0]!.decide = new_decide()),
	];

	for (const change of changes) {
		const draft = draft_from_saved(saved);

		change(draft);
		expect(draft_changed(draft, saved)).toBe(true);
	}
});

test('a step’s key is not part of what changed', () => {
	const draft = draft_from_saved(saved);

	draft.steps[0]!.key = 'another-key';

	expect(draft_changed(draft, saved)).toBe(false);
});

test('a new step is named after its agent and asks nothing yet', () => {
	const step = step_for({ id: 'agent-c', name: 'Reviewer' });

	expect(step).toEqual({
		key: expect.any(String),
		name: 'Reviewer',
		agent_id: 'agent-c',
		instructions: '',
		for_each: null,
		decide: null,
	});
	expect(step_for({ id: 'agent-c', name: 'Reviewer' }).key).not.toBe(
		step.key,
	);
});

test('a step moves to another step’s place, and the others close up', () => {
	const { steps } = draft_from_saved(saved);

	expect(names(move_step(steps, 0, 2))).toEqual([
		'Write',
		'Send',
		'Collect',
	]);
	expect(names(move_step(steps, 2, 0))).toEqual([
		'Send',
		'Collect',
		'Write',
	]);
	expect(names(move_step(steps, 1, 2))).toEqual([
		'Collect',
		'Send',
		'Write',
	]);
	// The same steps, not copies: the editor's fields stay bound.
	expect(move_step(steps, 0, 2)[2]).toBe(steps[0]);
	// The steps given are left as they were.
	expect(names(steps)).toEqual(['Collect', 'Write', 'Send']);
});

test('a move from or to a place that is not a step changes nothing', () => {
	const { steps } = draft_from_saved(saved);

	expect(move_step(steps, 0, -1)).toBe(steps);
	expect(move_step(steps, 2, 3)).toBe(steps);
	expect(move_step(steps, -1, 0)).toBe(steps);
	expect(move_step(steps, 3, 0)).toBe(steps);
});

test('removing takes out one step, or none when no step is selected', () => {
	const { steps } = draft_from_saved(saved);

	expect(names(remove_step(steps, 1))).toEqual(['Collect', 'Send']);
	expect(remove_step(steps, -1)).toBe(steps);
	expect(names(steps)).toEqual(['Collect', 'Write', 'Send']);
});

test('saving sends the workflow’s ID and the steps without their keys', () => {
	const draft = draft_from_saved(saved);

	draft.name = 'Monthly report';
	draft.steps = remove_step(draft.steps, 2);

	expect(save_payload('workflow-1', draft)).toEqual({
		workflow_id: 'workflow-1',
		name: 'Monthly report',
		description: 'Collect the numbers and write them up',
		steps: [
			{
				name: 'Collect',
				agent_id: 'agent-a',
				instructions: 'Read the sales sheet',
				for_each: null,
				decide: null,
			},
			{
				name: 'Write',
				agent_id: 'agent-b',
				instructions: 'Summarise the numbers',
				for_each: null,
				decide: null,
			},
		],
	});
});

test('a saved question read back with its keys in another order is unchanged', () => {
	const decide = new_decide();

	const stored = {
		...saved,
		steps: saved.steps.map((step, index) =>
			index === 0
				? {
						...step,
						decide: {
							on_no: decide.on_no,
							on_yes: decide.on_yes,
							if_true: decide.if_true,
							if_false: decide.if_false,
							question: decide.question,
						},
					}
				: step,
		),
	};

	const draft = draft_from_saved(saved);

	draft.steps[0]!.decide = decide;
	expect(draft_changed(draft, stored)).toBe(false);
});
