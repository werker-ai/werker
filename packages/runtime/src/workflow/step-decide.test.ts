import type { RunEventData } from '@werkerai/domain';
import { expect, test, vi } from 'vitest';
import { position_after_step } from './step-decide.ts';
import type { StepDecider } from './types.ts';

const decide = {
	question: 'Did it find any open pull requests?',
	if_true: 'It lists at least one.',
	if_false: 'It says there are none.',
	on_yes: 'skip_next',
	on_no: 'stop',
} as const;

const steps = [
	{ name: 'Find', instructions: 'Find PRs.', decide },
	{ name: 'Review', instructions: 'Review them.' },
	{ name: 'Report', instructions: 'Report.' },
];

const answering =
	(probability: number | null): StepDecider =>
	async () =>
		probability === null
			? { probability, why: 'no answer in 10 s' }
			: { probability, why: null };

function after(decider: StepDecider | undefined) {
	const lines: { text: string; data: RunEventData | undefined }[] =
		[];

	const position = position_after_step(
		{
			decide: decider,
			log: (_kind, text, data) => lines.push({ text, data }),
		},
		steps,
		0,
		'Two open PRs.',
	);

	return { position, lines };
}

test('a step without a question goes to the next without asking', async () => {
	const decider = vi.fn(answering(0.9));

	expect(
		await position_after_step(
			{ decide: decider, log: () => {} },
			steps,
			1,
			'Done.',
		),
	).toBe(2);
	expect(decider).not.toHaveBeenCalled();
});

test('asks about the step result only and skips on a clear yes', async () => {
	const decider = vi.fn(answering(0.9));
	const { position, lines } = after(decider);

	expect(await position).toBe(2);
	expect(decider).toHaveBeenCalledWith(
		expect.objectContaining({
			state: { step: 'Find', result: 'Two open PRs.' },
		}),
	);
	expect(lines.map((line) => line.text)).toEqual([
		'step 1 "Find" decided: yes (0.90): skipped the next step',
		'step 2 "Review" skipped',
	]);
	expect(lines[1]?.data).toMatchObject({
		type: 'step',
		index: 1,
		change: 'skipped',
	});
});

test('stops on a clear no', async () => {
	const { position, lines } = after(answering(0.12));

	expect(await position).toBeNull();
	expect(lines.map((line) => line.text)).toEqual([
		'step 1 "Find" decided: no (0.12): stopped the run',
	]);
});

test('goes on when unsettled, unanswered or without a classifier', async () => {
	const unsettled = after(answering(0.55));
	const failed = after(answering(null));
	const none = after(undefined);

	expect(await unsettled.position).toBe(1);
	expect(await failed.position).toBe(1);
	expect(await none.position).toBe(1);
	expect(
		[unsettled, failed, none].map((each) => each.lines[0]?.text),
	).toEqual([
		'step 1 "Find" decided: unsettled (0.55): went on',
		'step 1 "Find" decided: no answer (no answer in 10 s): went on',
		'step 1 "Find" decided: no answer (no classifier for this run): went on',
	]);
});
