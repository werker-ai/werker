import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { ToolExecutionApi } from '@earendil-works/pi-durable';
import { expect, test, vi } from 'vitest';
import { step_report, step_tools } from './step-tools.ts';
import type { StepReports } from './types.ts';

// SAFETY: the step tools do not read the harness API.
const api = {} as ToolExecutionApi;

const fake_reports = () => ({
	save: vi.fn<StepReports['save']>(async () => {}),
	load: vi.fn<StepReports['load']>(async () => undefined),
});

test('a done report is trimmed, its files listed once, its procedure kept', () => {
	expect(
		step_report({
			status: 'done',
			summary: ' Compared the pages. ',
			files: [' /work/a.csv ', '/work/a.csv', ' ', '/work/b.md'],
			reason: ' ',
			procedure: ' 1. curl ',
		}),
	).toEqual({
		status: 'done',
		summary: 'Compared the pages.',
		files: ['/work/a.csv', '/work/b.md'],
		reason: null,
		procedure: '1. curl',
		account: null,
	});
});

test('a procedure is kept only with done', () => {
	expect(
		step_report({
			status: 'needs_input',
			summary: '',
			reason: ' Which site? ',
			procedure: '1. curl',
		}),
	).toEqual({
		status: 'needs_input',
		summary: '',
		files: [],
		reason: 'Which site?',
		procedure: null,
		account: null,
	});
});

test('a done report keeps what was checked, assumed and worked around, trimmed', () => {
	expect(
		step_report({
			status: 'done',
			summary: 'Compared the pages.',
			checked: [' Fetched both pages: 200 each. ', ''],
			worked_around: ['Search failed; used the cached page.'],
		}).account,
	).toEqual({
		checked: ['Fetched both pages: 200 each.'],
		assumed: [],
		worked_around: ['Search failed; used the cached page.'],
	});
});

test('an account is kept only with done, and an empty one is none', () => {
	expect(
		step_report({
			status: 'failed',
			summary: '',
			reason: 'No access.',
			worked_around: ['Tried the cached page.'],
		}).account,
	).toBeNull();
	expect(
		step_report({
			status: 'done',
			summary: 'Done.',
			checked: [],
			assumed: [' '],
		}).account,
	).toBeNull();
});

test('finish_step is offered exactly as defined', () => {
	const { finish_step } = step_tools({ reports: fake_reports() });

	expect({
		name: finish_step.name,
		description: finish_step.description,
		parameters: JSON.stringify(finish_step.parameters),
		replay: finish_step.replay,
	}).toMatchInlineSnapshot(`
		{
		  "description": "End this step and report how it went: done with a markdown summary, any files under /work to keep, and what you checked, assumed and worked around; needs_input with the question only the person who asked can answer; or failed with why.",
		  "name": "finish_step",
		  "parameters": "{"type":"object","properties":{"status":{"enum":["done","needs_input","failed"]},"summary":{"type":"string"},"files":{"type":"array","items":{"type":"string"}},"reason":{"type":"string"},"procedure":{"type":"string"},"checked":{"type":"array","items":{"type":"string"}},"assumed":{"type":"array","items":{"type":"string"}},"worked_around":{"type":"array","items":{"type":"string"}}},"required":["status","summary"],"additionalProperties":false}",
		  "replay": "safe",
		}
	`);
});

test('a done step needs a summary; the others need a reason', () => {
	expect(() => step_report({ status: 'done', summary: ' ' })).toThrow(
		'A done step needs a summary.',
	);
	expect(() =>
		step_report({ status: 'needs_input', summary: 'x' }),
	).toThrow('Say what you need in reason, as a question.');
	expect(() =>
		step_report({ status: 'failed', summary: 'x', reason: ' ' }),
	).toThrow('Say why the step failed in reason.');
});

test('finish_step refuses until a step is running', async () => {
	const reports = fake_reports();
	const tools = step_tools({ reports });

	await expect(
		tools.finish_step.execute(
			{ status: 'done', summary: 'Done.' },
			api,
			BACKGROUND_CONTEXT,
		),
	).rejects.toThrow('No step is running.');
	expect(reports.save).not.toHaveBeenCalled();
});

test('finish_step saves the report for the current step and ends the step', async () => {
	const reports = fake_reports();
	const tools = step_tools({ reports });

	tools.set_current({ position: 2, name: 'Compare', agent_id: 'a1' });

	const result = await tools.finish_step.execute(
		{ status: 'failed', summary: '', reason: ' No access. ' },
		api,
		BACKGROUND_CONTEXT,
	);

	expect(result).toEqual({
		output: [{ type: 'text', text: 'Reported failed.' }],
		control: { terminate: true },
	});
	expect(reports.save).toHaveBeenCalledExactlyOnceWith(
		2,
		'Compare',
		{
			status: 'failed',
			summary: '',
			files: [],
			reason: 'No access.',
			procedure: null,
			account: null,
		},
		'a1',
	);
});

test('finish_step saves nothing when the report is incomplete', async () => {
	const reports = fake_reports();
	const tools = step_tools({ reports });

	tools.set_current({ position: 0, name: 'Fetch' });

	await expect(
		tools.finish_step.execute(
			{ status: 'done', summary: '' },
			api,
			BACKGROUND_CONTEXT,
		),
	).rejects.toThrow('A done step needs a summary.');
	expect(reports.save).not.toHaveBeenCalled();
});

test('a step has the room tools only in a room', () => {
	const room = { instructions: 'Room.', ask: vi.fn(async () => {}) };

	const names = (tools: ReturnType<typeof step_tools>) =>
		tools.step_extension.tools?.map((tool) => tool.name);

	expect(names(step_tools({ reports: fake_reports() }))).toEqual([
		'finish_step',
	]);
	expect(
		names(step_tools({ reports: fake_reports(), room })),
	).toEqual(['finish_step', 'ask_members', 'open_room']);
});
