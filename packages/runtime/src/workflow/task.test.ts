import { expect, test } from 'vitest';
import { initial_checkpoint } from './task.ts';

const step = { name: 'Report', instructions: 'Write it.' };

test('a task given no steps starts by generating them', () => {
	expect(
		initial_checkpoint({ description: 'Check the site.' }),
	).toEqual({ phase: 'generate' });
	expect(initial_checkpoint({ steps: [] })).toEqual({
		phase: 'generate',
	});
});

test('a task given steps starts at the first, with no outputs', () => {
	expect(initial_checkpoint({ steps: [step] })).toEqual({
		phase: 'step',
		steps: [step],
		index: 0,
		outputs: [],
	});
});

test('a resumed task starts at the step that asked, with the outputs so far', () => {
	const outputs = [{ name: 'Fetch', summary: 'Done.', files: [] }];

	expect(
		initial_checkpoint({
			steps: [step, step],
			resume: {
				index: 1,
				outputs,
				needs: 'Which site?',
				answer: 'example.com',
			},
		}),
	).toEqual({
		phase: 'step',
		steps: [step, step],
		index: 1,
		outputs,
	});
});

test('a task that sets up a team starts at the team', () => {
	expect(initial_checkpoint({ team: true, segment: 0 })).toEqual({
		phase: 'team',
	});
});

test('a task that changes a starter starts at the starter', () => {
	expect(initial_checkpoint({ starter: true, segment: 0 })).toEqual({
		phase: 'starter',
	});
});
