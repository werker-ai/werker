import { get_audit_page } from '#lib/remote/admin.remote.js';
import { first_page, type AuditEvent } from '@werkerai/domain';
import * as Tooltip from '@werkerai/ui/tooltip';
import { beforeEach, expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import AuditPages from './audit-pages.svelte';

vi.mock('#lib/remote/admin.remote.js', () => ({
	get_audit_page: vi.fn(),
}));

const event = (index: number): AuditEvent => ({
	id: `event-${index}`,
	workspace_id: 'workspace',
	at: new Date(
		Date.UTC(2026, 10, 23, 12, 0, 0) - index * 1000,
	).toISOString(),
	action: 'shell.ran',
	source: 'agent',
	actor_user_id: null,
	actor_label: null,
	level: 'info',
	message: `Ran command ${index}.`,
	data: { exit_code: 0, duration_ms: 12 },
	entities: [
		{ type: 'run', id: 'run-id', label: 'run-id', role: 'primary' },
	],
});

const events = (from: number, count: number) =>
	Array.from({ length: count }, (_, index) => event(from + index));

beforeEach(() => {
	vi.clearAllMocks();
});

const log = (from: number, count: number, total: number) => ({
	rows: events(from, count),
	page: from / 50,
	total,
	all: total,
	options: {},
});

test('asks for the next page of the log when it is opened', async () => {
	vi.mocked(get_audit_page)
		.mockResolvedValueOnce(log(0, 50, 250))
		.mockResolvedValueOnce(log(50, 50, 250));
	await render(
		AuditPages,
		{
			label: 'Audit events',
			empty_text: 'Nothing recorded yet.',
		},
		{ wrapper: Tooltip.Provider },
	);
	await expect
		.element(page.getByText('1–50 of 250 events'))
		.toBeVisible();
	await page.getByRole('button', { name: 'Next page' }).click();
	expect(get_audit_page).toHaveBeenLastCalledWith({
		entity_type: undefined,
		entity_id: undefined,
		list: { ...first_page, page: 1 },
	});
	await expect
		.element(page.getByText('Ran command 99.'))
		.toBeVisible();
});

test("a run's events leave out the run column and need no paging", async () => {
	vi.mocked(get_audit_page).mockResolvedValueOnce(log(0, 3, 3));
	await render(
		AuditPages,
		{
			entity: { type: 'run', id: 'run-id' },
			label: 'Audit events of this run',
			empty_text: 'Nothing recorded for this run yet.',
			in_run: true,
		},
		{ wrapper: Tooltip.Provider },
	);
	await expect
		.element(page.getByText('Ran command 2.'))
		.toBeVisible();
	expect(get_audit_page).toHaveBeenCalledWith({
		entity_type: 'run',
		entity_id: 'run-id',
		list: first_page,
	});
	await expect
		.element(page.getByRole('columnheader', { name: 'Run' }))
		.not.toBeInTheDocument();
	await expect
		.element(page.getByRole('button', { name: 'Next page' }))
		.not.toBeInTheDocument();
});
