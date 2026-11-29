import {
	generated_workflow_problems,
	workflow_step_problems,
} from '@werkerai/rules';
import { expect, test } from 'vitest';

test('accepts named steps with instructions', () => {
	expect(
		workflow_step_problems([
			{ name: 'facts', instructions: 'List facts.' },
			{ name: 'summary', instructions: 'Summarise them.' },
		]),
	).toEqual([]);
});

test('rejects an empty workflow', () => {
	expect(workflow_step_problems([])).toEqual([
		'A workflow needs at least one step.',
	]);
});

test('names the instructions field as the reader knows it', () => {
	expect(
		workflow_step_problems([{ name: 'draft', instructions: ' ' }], {
			instructions: 'a task',
		}),
	).toEqual(['Step "draft" needs a task.']);
});

test('reports missing names, missing instructions and duplicates', () => {
	expect(
		workflow_step_problems([
			{ name: ' ', instructions: 'Do something.' },
			{ name: 'draft', instructions: '' },
			{ name: 'Draft', instructions: 'Again.' },
		]),
	).toEqual([
		'Step 1 needs a name.',
		'Step "draft" needs instructions.',
		'Step "Draft" uses a name another step already has.',
	]);
});

test('accepts a generated workflow whose steps use its agents', () => {
	expect(
		generated_workflow_problems({
			name: 'Weekly report',
			agents: [
				{ name: 'researcher', instructions: 'You gather facts.' },
				{ name: 'writer', instructions: 'You write plainly.' },
			],
			steps: [
				{
					name: 'facts',
					agent: 'researcher',
					instructions: 'List facts.',
				},
				{
					name: 'draft',
					agent: 'Writer',
					instructions: 'Write it up.',
				},
			],
		}),
	).toEqual([]);
});

test('accepts a coherent agent job and rejects an agent plan with multiple stages', () => {
	const agent = { name: 'Analyst', instructions: 'Analyse data.' };

	const step = {
		name: 'Report',
		agent: 'Analyst',
		instructions: 'Fetch, analyse, check, and write a report.',
	};

	expect(
		generated_workflow_problems({
			kind: 'agent',
			name: 'Report',
			agents: [agent],
			steps: [step],
		}),
	).toEqual([]);
	expect(
		generated_workflow_problems({
			kind: 'agent',
			name: 'Report',
			agents: [agent],
			steps: [step, { ...step, name: 'Review' }],
		}),
	).toContain('An agent plan needs exactly one agent and one task.');
	// A workflow may use the same agent in several distinct stages.
	expect(
		generated_workflow_problems({
			kind: 'workflow',
			name: 'Report',
			agents: [agent],
			steps: [step, { ...step, name: 'Review' }],
		}),
	).toEqual([]);
});

test('reports undefined, unused and duplicate agents', () => {
	expect(
		generated_workflow_problems({
			name: ' ',
			agents: [
				{ name: 'writer', instructions: 'You write.' },
				{ name: 'Writer', instructions: '' },
				{ name: 'editor', instructions: 'You edit.' },
			],
			steps: [
				{ name: 'draft', agent: 'writer', instructions: 'Write.' },
				{ name: 'check', agent: 'checker', instructions: 'Check.' },
			],
		}),
	).toEqual([
		'The workflow needs a name.',
		'Agent "Writer" needs instructions.',
		'Agent "Writer" uses a name another agent already has.',
		'Step "check" uses agent "checker", which is not defined.',
		'Agent "editor" is not used by any step.',
	]);
});

const decide = {
	question: 'Did it find any open pull requests?',
	if_true: 'It lists at least one.',
	if_false: 'It says there are none.',
	on_yes: 'go_on',
	on_no: 'stop',
} as const;

test('accepts a decide question on a step with one after it', () => {
	expect(
		workflow_step_problems([
			{ name: 'find', instructions: 'Find PRs.', decide },
			{ name: 'review', instructions: 'Review them.' },
		]),
	).toEqual([]);
});

test('a decide question needs its text and two different actions', () => {
	expect(
		workflow_step_problems([
			{
				name: 'find',
				instructions: 'Find PRs.',
				decide: {
					...decide,
					question: ' ',
					if_false: '',
					on_no: 'go_on',
				},
			},
			{ name: 'review', instructions: 'Review them.' },
		]),
	).toEqual([
		'Step "find" needs a question to decide with.',
		'Step "find" needs to say what yes and no mean.',
		'Step "find" does the same for yes and no.',
	]);
});

test('a decide question needs a step after it to decide about', () => {
	expect(
		workflow_step_problems([
			{ name: 'find', instructions: 'Find PRs.' },
			{ name: 'review', instructions: 'Review.', decide },
		]),
	).toEqual([
		'Step "review" is the last step, so there is nothing after it to decide about.',
	]);
});

test('before a for_each step a decide question only goes on or stops', () => {
	const steps = (on_no: 'stop' | 'skip_next') => [
		{
			name: 'find',
			instructions: 'List PRs.',
			decide: { ...decide, on_no },
		},
		{ name: 'review', instructions: 'Review one.', for_each: 3 },
	];

	expect(workflow_step_problems(steps('stop'))).toEqual([]);
	expect(workflow_step_problems(steps('skip_next'))).toEqual([
		'Step "find" comes before a step that runs once per item, so it can only go on or stop.',
	]);
});
