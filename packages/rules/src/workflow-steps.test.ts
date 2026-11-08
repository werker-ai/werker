import { workflow_step_problems } from '@werkerai/rules';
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
