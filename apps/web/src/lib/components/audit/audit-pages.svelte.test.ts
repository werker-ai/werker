import { get_audit } from '#lib/admin.remote.js';
import type { AuditEvent } from '@werkerai/domain';
import { beforeEach, expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import AuditPages from './audit-pages.svelte';

vi.mock('#lib/admin.remote.js', () => ({ get_audit: vi.fn() }));

const event = (index: number): AuditEvent => ({
	id: `event-${index}`,
	tenant_id: 'tenant',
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

test('loads the page after the oldest loaded event and appends it', async () => {
	vi.mocked(get_audit)
		.mockResolvedValueOnce({
			events: events(0, 200),
			instance_events: [],
		})
		.mockResolvedValueOnce({
			events: events(200, 50),
			instance_events: [],
		});
	await render(AuditPages, {
		label: 'Audit events',
		empty_text: 'Nothing recorded yet.',
	});
	await expect
		.element(page.getByText('200 events loaded.', { exact: false }))
		.toBeVisible();
	await page.getByRole('button', { name: 'Show older' }).click();
	expect(get_audit).toHaveBeenLastCalledWith({
		limit: 200,
		entity_type: undefined,
		entity_id: undefined,
		before: 'event-199',
	});
	// A short page is the end of the log: nothing older to ask for.
	await expect
		.element(page.getByRole('button', { name: 'Show older' }))
		.not.toBeInTheDocument();
	await expect
		.element(page.getByText('Ran command 249.'))
		.toBeVisible();
});

test("a run's events leave out the run column and need no paging", async () => {
	vi.mocked(get_audit).mockResolvedValueOnce({
		events: events(0, 3),
		instance_events: [],
	});
	await render(AuditPages, {
		entity: { type: 'run', id: 'run-id' },
		label: 'Audit events of this run',
		empty_text: 'Nothing recorded for this run yet.',
		in_run: true,
	});
	await expect
		.element(page.getByText('Ran command 2.'))
		.toBeVisible();
	expect(get_audit).toHaveBeenCalledWith({
		limit: 200,
		entity_type: 'run',
		entity_id: 'run-id',
	});
	await expect
		.element(page.getByRole('columnheader', { name: 'Run' }))
		.not.toBeInTheDocument();
	await expect
		.element(page.getByRole('button', { name: 'Show older' }))
		.not.toBeInTheDocument();
});
