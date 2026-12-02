import {
	create_agent,
	rename_workflow,
	save_workflow,
} from '#lib/remote/workflows.remote.js';
import type { AgentSummary, Workflow } from '@werkerai/domain';
import * as Tooltip from '@werkerai/ui/tooltip';
import { beforeEach, expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page, userEvent } from 'vitest/browser';
import Fixture from './workflow-editor.test-fixture.svelte';

vi.mock('#lib/remote/workflows.remote.js', () => ({
	create_agent: Object.assign(vi.fn(), { pending: 0 }),
	save_workflow: vi.fn(),
	rename_workflow: vi.fn(),
}));

const agent = (id: string, name: string): AgentSummary => ({
	id,
	name,
	instructions: `${name} instructions`,
	task: '',
	created_at: '2026-11-20T10:00:00Z',
	updated_at: '2026-11-20T10:00:00Z',
	workflow_count: 1,
});

const agents = [
	agent('agent-a', 'Analyst'),
	agent('agent-b', 'Writer'),
];

const workflow: Workflow = {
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
	],
	source_run_id: null,
	created_at: '2026-11-20T10:00:00Z',
	updated_at: '2026-11-20T10:00:00Z',
};

const button = (name: string) =>
	page.getByRole('button', { name, exact: true });

const run = () => page.getByTestId('run');

beforeEach(() => {
	vi.clearAllMocks();
	vi.mocked(save_workflow).mockResolvedValue(undefined);
	vi.mocked(rename_workflow).mockResolvedValue(undefined);
});

test('nothing to save until the workflow is edited, and discarding puts it back', async () => {
	await render(
		Fixture,
		{ workflow, agents },
		{ wrapper: Tooltip.Provider },
	);

	await expect.element(run()).toHaveTextContent('Run: saved');
	await expect.element(button('Save')).not.toBeInTheDocument();
	await expect
		.element(
			page.getByText('Select a step on the canvas to edit it.'),
		)
		.toBeVisible();

	await page.getByText('Collect', { exact: true }).click();
	await page.getByRole('textbox', { name: 'Name' }).fill('Gather');

	await expect.element(run()).toHaveTextContent('Run: unsaved');
	await expect
		.element(page.getByText('Unsaved changes'))
		.toBeVisible();

	await button('Discard changes').click();

	await expect.element(run()).toHaveTextContent('Run: saved');
	expect(save_workflow).not.toHaveBeenCalled();
});

test('clicking the name renames the workflow on its own, without its unsaved steps', async () => {
	await render(
		Fixture,
		{ workflow, agents },
		{ wrapper: Tooltip.Provider },
	);

	await page.getByRole('button', { name: 'Weekly report' }).click();
	await page
		.getByRole('textbox', { name: 'Workflow name' })
		.fill('Monthly report');
	await userEvent.keyboard('{Enter}');

	expect(rename_workflow).toHaveBeenCalledExactlyOnceWith({
		workflow_id: 'workflow-1',
		name: 'Monthly report',
		description: 'Collect the numbers and write them up',
	});
	expect(save_workflow).not.toHaveBeenCalled();
});

test('a selected step is edited, moved and saved without its key', async () => {
	await render(
		Fixture,
		{ workflow, agents },
		{ wrapper: Tooltip.Provider },
	);

	await page.getByText('Collect', { exact: true }).click();

	await expect
		.element(page.getByRole('heading', { name: 'Step 1' }))
		.toBeVisible();
	await expect.element(button('Move earlier')).toBeDisabled();

	await page.getByRole('textbox', { name: 'Name' }).fill('Gather');
	await page
		.getByRole('textbox', { name: 'Task' })
		.fill('Read every sheet');
	await button('Move later').click();

	await expect
		.element(page.getByRole('heading', { name: 'Step 2' }))
		.toBeVisible();
	await expect.element(button('Move later')).toBeDisabled();

	await button('Save').click();

	expect(save_workflow).toHaveBeenCalledExactlyOnceWith({
		workflow_id: 'workflow-1',
		name: 'Weekly report',
		description: 'Collect the numbers and write them up',
		steps: [
			{
				name: 'Write',
				agent_id: 'agent-b',
				instructions: 'Summarise the numbers',
				for_each: null,
				decide: null,
			},
			{
				name: 'Gather',
				agent_id: 'agent-a',
				instructions: 'Read every sheet',
				for_each: null,
				decide: null,
			},
		],
	});
});

test('a step is removed, and one is added for an agent from the picker', async () => {
	await render(
		Fixture,
		{ workflow, agents },
		{ wrapper: Tooltip.Provider },
	);

	await page.getByText('Write', { exact: true }).click();
	await button('Remove step').click();

	await expect
		.element(
			page.getByText('Select a step on the canvas to edit it.'),
		)
		.toBeVisible();

	await button('Add a step…').click();
	await page.getByRole('option', { name: 'Writer' }).click();

	// The new step is selected, named after its agent, with no task yet.
	await expect
		.element(page.getByRole('heading', { name: 'Step 2' }))
		.toBeVisible();
	await expect
		.element(page.getByRole('textbox', { name: 'Name' }))
		.toHaveValue('Writer');

	// It runs once per item the step before lists, three at a time.
	await page
		.getByRole('switch', {
			name: 'Run once per item the step before lists',
		})
		.click();
	await expect
		.element(page.getByRole('spinbutton', { name: 'Jobs at once' }))
		.toHaveValue(3);
	await expect
		.element(
			page.getByText('A job gets only its item', { exact: false }),
		)
		.toBeVisible();

	await button('Save').click();

	expect(save_workflow).toHaveBeenCalledExactlyOnceWith(
		expect.objectContaining({
			steps: [
				{
					name: 'Collect',
					agent_id: 'agent-a',
					instructions: 'Read the sales sheet',
					for_each: null,
					decide: null,
				},
				{
					name: 'Writer',
					agent_id: 'agent-b',
					instructions: '',
					for_each: 3,
					decide: null,
				},
			],
		}),
	);
});

test('a new agent is created from the picker and added as a step', async () => {
	vi.mocked(create_agent).mockResolvedValue(
		agent('agent-c', 'Reviewer'),
	);
	await render(
		Fixture,
		{ workflow, agents },
		{ wrapper: Tooltip.Provider },
	);

	await button('Add a step…').click();
	await page.getByRole('option', { name: 'New agent' }).click();

	await expect
		.element(page.getByRole('heading', { name: 'New agent' }))
		.toBeVisible();
	await expect.element(button('Create and add')).toBeDisabled();

	await page.getByRole('textbox', { name: 'Name' }).fill('Reviewer');
	await page
		.getByRole('textbox', { name: 'Role' })
		.fill('Checks the report');
	await button('Create and add').click();

	expect(create_agent).toHaveBeenCalledExactlyOnceWith({
		name: 'Reviewer',
		instructions: 'Checks the report',
	});
	await expect
		.element(page.getByRole('heading', { name: 'Step 3' }))
		.toBeVisible();
	await expect
		.element(page.getByRole('heading', { name: 'New agent' }))
		.not.toBeInTheDocument();
});

test('a failure to create an agent is shown and the dialog keeps what was typed', async () => {
	// What a failed remote function throws: the server's error body.
	vi.mocked(create_agent).mockRejectedValue({
		body: { message: 'That name is taken' },
	});
	await render(
		Fixture,
		{ workflow, agents },
		{ wrapper: Tooltip.Provider },
	);

	await button('Add a step…').click();
	await page.getByRole('option', { name: 'New agent' }).click();
	await page.getByRole('textbox', { name: 'Name' }).fill('Analyst');
	await page.getByRole('textbox', { name: 'Role' }).fill('Counts');
	await button('Create and add').click();

	// The editor shows it, behind the dialog that is still open.
	await expect
		.element(page.getByRole('alert', { includeHidden: true }))
		.toHaveTextContent('That name is taken');
	await expect
		.element(page.getByRole('textbox', { name: 'Name' }))
		.toHaveValue('Analyst');
	await expect.element(run()).toHaveTextContent('Run: saved');
});
