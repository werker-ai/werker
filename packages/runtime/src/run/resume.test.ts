import type { RunForExecution } from '@werkerai/db';
import { expect, test } from 'vitest';
import { creation_prompt } from '../workflow/generate-brief.ts';
import { prompt_for } from '../workflow/step-brief.ts';
import { next_pause, task_input } from './resume.ts';

const run: RunForExecution = {
	id: '00000000-0000-4000-8000-000000000001',
	agent_id: null,
	connection_id: 'connection',
	model_id: 'model',
	instructions: 'Task',
	workflow: { steps: [{ name: 'Work', instructions: 'Task' }] },
	generate: false,
	shape: false,
	factory_run: false,
	team_setup: false,
	starter_change: false,
	pause: null,
	resumes: 0,
	time_zone: null,
	picks: null,
	project_id: null,
	adapter: 'openai',
	base_url: null,
	secret_id: 'secret',
	sealed: 'sealed-fixture',
};

test('a first segment starts from the steps, or from the description to generate from', () => {
	expect(task_input(run, 0)).toEqual({
		steps: run.workflow!.steps,
		segment: 0,
	});
	expect(
		task_input({ ...run, workflow: null, generate: true }, 0),
	).toEqual({ description: 'Task', segment: 0 });
});

test('a run resumed without an answer is refused', () => {
	expect(() => task_input(run, 1)).toThrow(
		'The run was resumed without an answer',
	);
	expect(() =>
		task_input(
			{ ...run, pause: { index: 0, needs: 'Which?', outputs: [] } },
			1,
		),
	).toThrow('The run was resumed without an answer');
});

test('two consecutive pauses retain the first answer in the resumed prompt', () => {
	const first = next_pause(null, 0, 'Which site?', []);

	const second = next_pause(
		{ ...first, answer: 'Example' },
		0,
		'Which page?',
		[],
	);

	const input = task_input(
		{ ...run, pause: { ...second, answer: 'About' }, resumes: 2 },
		2,
	);

	expect(input.resume?.history).toEqual([
		{ needs: 'Which site?', answer: 'Example' },
	]);

	const prompt = prompt_for(
		run.workflow!.steps[0]!,
		[],
		input.resume,
	);

	expect(prompt).toContain('Which site?');
	expect(prompt).toContain('Example');
	expect(prompt).toContain('Which page?');
	expect(prompt).toContain('About');
});

test('a run whose creation asked for details resumes creation with the answers', () => {
	const pause = next_pause(null, -1, 'Sites: Which sites?', []);

	const input = task_input(
		{
			...run,
			instructions: 'Check my competitors each morning.',
			workflow: null,
			generate: true,
			pause: { ...pause, answer: 'Sites: a.com, b.com' },
			resumes: 1,
		},
		1,
	);

	expect(input.steps).toBeUndefined();
	expect(input.segment).toBe(1);

	const prompt = creation_prompt(
		input.description ?? '',
		input.asked,
	);

	expect(prompt).toContain('Check my competitors each morning.');
	expect(prompt).toContain('Sites: Which sites?');
	expect(prompt).toContain('Sites: a.com, b.com');
});

test('a run whose creation stopped for setup plans again when continued', () => {
	const input = task_input(
		{
			...run,
			instructions: 'Read example.com.',
			workflow: null,
			generate: true,
			pause: {
				index: -1,
				needs: 'Not created yet.',
				outputs: [],
				setup: [
					{
						ability: 'web',
						hosts: ['example.com'],
						connection: null,
						service: null,
						ready: false,
						missing: 'sandbox',
					},
				],
				answer: 'Set up. Check again.',
			},
			resumes: 1,
		},
		1,
	);

	expect(input.asked?.setup).toBe(true);

	const prompt = creation_prompt(
		input.description ?? '',
		input.asked,
	);

	expect(prompt).toContain('Read example.com.');
	expect(prompt).toContain('was not set up');
	expect(prompt).not.toContain('They answered');
});

test('pause history is bounded and does not cross steps', () => {
	let pause = next_pause(null, 0, 'Question', []);

	for (let i = 0; i < 12; i++) {
		pause = next_pause(
			{ ...pause, answer: `${i}`.repeat(5000) },
			0,
			`Question ${i}`,
			[],
		);
	}

	expect(pause.history).toHaveLength(10);
	expect(pause.history?.[0]?.answer).toHaveLength(4000);
	expect(
		next_pause({ ...pause, answer: 'Done' }, 1, 'Next step?', [])
			.history,
	).toBeUndefined();
});

test('legacy pause without history resumes normally', () => {
	const input = task_input(
		{
			...run,
			pause: {
				index: 0,
				needs: 'Question?',
				answer: 'Answer',
				outputs: [],
			},
			resumes: 1,
		},
		1,
	);

	expect(
		prompt_for(run.workflow!.steps[0]!, [], input.resume),
	).toContain('The answer: Answer');
});

test('a run that sets up a team starts at the team, not at steps or generation', () => {
	expect(
		task_input({ ...run, workflow: null, team_setup: true }, 0),
	).toEqual({ team: true, segment: 0 });
});

test('a run that changes a starter starts at the starter, in one segment', () => {
	expect(
		task_input({ ...run, workflow: null, starter_change: true }, 0),
	).toEqual({ starter: true, segment: 0 });
});
