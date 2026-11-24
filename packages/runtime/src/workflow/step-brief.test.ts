import { expect, test } from 'vitest';
import { output_text, step_instructions } from './step-brief.ts';

const agent = { name: 'Researcher', instructions: 'Find the pages.' };

test('a step without an agent is told only how to finish', () => {
	const text = step_instructions(undefined, null);

	expect(text).toMatch(
		/^You do one step of a Werker workflow\.\n\nWhen the task is done, or cannot be done, call finish_step once\./,
	);
	expect(text).toMatch(
		/Do not report done when you did not do the work\.$/,
	);
});

test('a step with an agent gets its name and standing instructions before how to finish', () => {
	const text = step_instructions(agent, null);

	expect(text).toMatch(
		/^You are the "Researcher" agent in a Werker workflow\.\n\nFind the pages\.\n\nWhen the task is done/,
	);
	expect(text).not.toContain('Saved procedure');
});

test('a saved procedure comes after the agent’s instructions', () => {
	const text = step_instructions(agent, '1. curl the page');

	expect(text).toContain(
		'Find the pages.\n\nSaved procedure from an earlier run of this agent. Follow it when it fits the task; if a part no longer works, do the task another way and report the corrected procedure.\n\n1. curl the page\n\nWhen the task is done',
	);
});

test('an earlier step’s output is its summary under a heading', () => {
	expect(
		output_text({
			name: 'Fetch',
			summary: 'Three pages.',
			files: [],
		}),
	).toBe('## Output of step "Fetch"\n\nThree pages.');
});

test('an earlier step’s files are listed after its summary', () => {
	expect(
		output_text({
			name: 'Compare',
			summary: 'Two changed.',
			files: ['/work/a.csv', '/work/b.md'],
		}),
	).toBe(
		'## Output of step "Compare"\n\nTwo changed.\n\nFiles: /work/a.csv, /work/b.md',
	);
});
