import { expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import type { FactoryWorkflowAttachment } from '@werkerai/domain';

// The picker's own input, as the remote command takes it.
type AttachInput = {
	factory_id: string;
	workflow_id: string;
	requirement: 'available' | 'required';
	kind_of_work?: string;
	applies_when?: string;
};

const mocks = vi.hoisted(() => ({
	// SAFETY: the mocked remote hands these back; each test sets them
	// before rendering, with the domain's own shapes.
	attachments: [] as FactoryWorkflowAttachment[],
	// SAFETY: the saved workflows the mocked remote offers, set per test.
	saved: [] as { id: string; name: string }[],
	attach: vi.fn(async (_input: AttachInput) => {}),
	detach: vi.fn(
		async (_input: {
			factory_id: string;
			attachment_id: string;
		}) => {},
	),
}));

vi.mock('#lib/remote/factories.remote.js', () => ({
	get_factory_workflows: vi.fn(async () => mocks.attachments),
	get_attachable_workflows: vi.fn(async () => ({
		rows: mocks.saved,
		page: 0,
		total: mocks.saved.length,
		all: mocks.saved.length,
		options: {},
	})),
	attach_factory_workflow: mocks.attach,
	detach_factory_workflow: mocks.detach,
}));

vi.mock('svelte-sonner', () => ({ toast: { success: vi.fn() } }));

import FactoryWorkflows from './factory-workflows.svelte';

const factory_id = '00000000-0000-4000-8000-000000000001';

// The header button opens the add form; the form's own submit attaches.
const open_form = () =>
	page
		.getByRole('button', { name: 'Attach workflow' })
		.first()
		.click();

const submit = () =>
	page
		.getByRole('button', { name: 'Attach workflow' })
		.last()
		.click();

test.beforeEach(() => {
	mocks.attachments = [];
	mocks.saved = [
		{ id: 'wf-review', name: 'Editorial review' },
		{ id: 'wf-publish', name: 'Publish' },
	];
	mocks.attach.mockClear();
});

test('attaching an available workflow sends available terms', async () => {
	await render(FactoryWorkflows, { factory_id, can_edit: true });

	await open_form();
	await page.getByRole('combobox', { name: 'Workflow' }).click();
	await page
		.getByRole('option', { name: 'Editorial review' })
		.click();
	await submit();

	expect(mocks.attach).toHaveBeenCalledOnce();
	const sent = mocks.attach.mock.calls[0]![0];
	expect(sent.requirement).toBe('available');
	expect(sent.workflow_id).toBe('wf-review');
});

test('a required attachment with no kind shows the validation error', async () => {
	await render(FactoryWorkflows, { factory_id, can_edit: true });

	await open_form();
	await page.getByRole('combobox', { name: 'Workflow' }).click();
	await page.getByRole('option', { name: 'Publish' }).click();
	await page.getByRole('combobox', { name: 'Terms' }).click();
	await page.getByRole('option', { name: 'Required' }).click();
	await page.getByRole('textbox', { name: 'Kind of work' }).fill('');
	await submit();

	expect(mocks.attach).not.toHaveBeenCalled();
	await expect
		.element(
			page.getByText(
				'A required workflow needs the kind of work it is for.',
			),
		)
		.toBeVisible();
});

test('a required attachment with a kind is sent', async () => {
	await render(FactoryWorkflows, { factory_id, can_edit: true });

	await open_form();
	await page.getByRole('combobox', { name: 'Workflow' }).click();
	await page.getByRole('option', { name: 'Publish' }).click();
	await page.getByRole('combobox', { name: 'Terms' }).click();
	await page.getByRole('option', { name: 'Required' }).click();
	await page
		.getByRole('textbox', { name: 'Kind of work' })
		.fill('every article it delivers');
	await submit();

	expect(mocks.attach).toHaveBeenCalledOnce();
	const sent = mocks.attach.mock.calls[0]![0];
	expect(sent.requirement).toBe('required');
	expect(sent.kind_of_work).toBe('every article it delivers');
});

test('saved terms are shown after a reload', async () => {
	mocks.attachments = [
		{
			id: 'a1',
			factory_id,
			workflow_id: 'wf-review',
			workflow_name: 'Editorial review',
			requirement: 'required',
			kind_of_work: 'every article it delivers',
			applies_when: 'before delivery',
			created_at: '2026-01-01T00:00:00Z',
		},
	];

	await render(FactoryWorkflows, { factory_id, can_edit: true });

	await expect
		.element(page.getByText('Required for every article it delivers'))
		.toBeVisible();
	await expect
		.element(page.getByText('Applies before delivery'))
		.toBeVisible();
});

test('a workflow already attached is not offered again', async () => {
	mocks.attachments = [
		{
			id: 'a1',
			factory_id,
			workflow_id: 'wf-review',
			workflow_name: 'Editorial review',
			requirement: 'available',
			kind_of_work: '',
			applies_when: '',
			created_at: '2026-01-01T00:00:00Z',
		},
	];
	mocks.saved = [{ id: 'wf-review', name: 'Editorial review' }];

	await render(FactoryWorkflows, { factory_id, can_edit: true });

	await open_form();

	await expect
		.element(
			page.getByText(
				'Every workflow that matches is already attached.',
			),
		)
		.toBeVisible();
});
