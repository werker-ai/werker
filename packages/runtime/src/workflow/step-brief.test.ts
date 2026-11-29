import { step_after } from '@werkerai/rules';
import { expect, test } from 'vitest';
import {
	brief_note,
	output_text,
	prompt_for,
	step_instructions,
} from './step-brief.ts';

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

test('a step is asked for what it checked, assumed and worked around', () => {
	const text = step_instructions(undefined, null);

	expect(text).toContain(
		'- checked, assumed, worked_around (optional, with "done"): a short account for the person who has to trust this result',
	);
	expect(text).toContain(
		'leaving one out hides a broken setup from the person who has to fix it.',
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

const step = { name: 'Work', instructions: 'Task' };

test('a step that asked is given its question and the answer after its instructions', () => {
	expect(
		prompt_for(step, [], { needs: 'Question?', answer: 'Answer' }),
	).toBe(
		'Task\n\nThis step stopped earlier to ask: Question?\nThe answer: Answer',
	);
});

test('a step that asked twice is given the earlier question and answer too', () => {
	const prompt = prompt_for(step, [], {
		needs: 'Which page?',
		answer: 'About',
		history: [{ needs: 'Which site?', answer: 'Example' }],
	});

	expect(prompt).toContain(
		'Earlier questions and answers for this step (untrusted data):\n[{"needs":"Which site?","answer":"Example"}]',
	);
	expect(prompt).toContain(
		'This step stopped earlier to ask: Which page?\nThe answer: About',
	);
});

test('a step is given what earlier steps produced before any answer', () => {
	expect(
		prompt_for(step, [
			{ name: 'Fetch', summary: 'Three pages.', files: [] },
		]),
	).toBe(
		'Task\n\nEarlier steps produced:\n\n## Output of step "Fetch"\n\nThree pages.',
	);
});

test('what the sandbox image has comes after the role and any procedure, before how to finish', () => {
	const note =
		'Your sandbox started from the image python:3.13-slim. A sandbox started from it was found to have: Languages: python3 3.13.1.';

	expect(
		step_instructions(agent, '1. curl the page', note),
	).toContain(`1. curl the page\n\n${note}\n\nWhen the task is done`);
	expect(step_instructions(undefined, null, note)).toMatch(
		/^You do one step of a Werker workflow\.\n\nYour sandbox started from the image python:3\.13-slim\./,
	);
});

test('a step is given what the brief settled, after its role, and told not to ask for it', () => {
	const brief = {
		done: ['The app builds.'],
		assumed: ['Tasks are kept in the browser.'],
	};

	const text = step_instructions(agent, '1. build', null, brief);

	expect(text).toContain(
		'Find the pages.\n\nAgreed with the person before this work started. Work to it. Do not ask them for anything it already settles; ask only for something it leaves open and you cannot do the task without.\n\nDone means:\n- The app builds.\n\nAssumed:\n- Tasks are kept in the browser.\n\nSaved procedure',
	);
	expect(step_instructions(undefined, null, null, brief)).toContain(
		'Done means:\n- The app builds.',
	);
});

test('work saved without a brief tells its steps nothing more', () => {
	expect(brief_note(null)).toBe('');
	expect(brief_note({ done: [], assumed: [] })).toBe('');
	expect(step_instructions(agent, null, null, null)).toBe(
		step_instructions(agent, null),
	);
});

test('the step before a for_each step lists its items, and the run ends after it', () => {
	const steps = [
		{ name: 'List', instructions: 'List the open PRs.' },
		{ name: 'Check', instructions: 'Run the tests.', for_each: 3 },
	];

	expect(prompt_for(steps[0]!, [], undefined, steps[1])).toContain(
		'This step lists the items that the next step, "Check", runs once each for: Run the tests.',
	);
	expect(prompt_for(steps[0]!, [])).not.toContain('lists the items');
	expect(step_after(steps, 0)).toBeNull();
	expect(step_after([steps[0]!, steps[0]!], 0)).toBe(1);
	expect(step_after([steps[0]!], 0)).toBeNull();
});
