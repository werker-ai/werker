import type { FactoryTeamSetup, RunEvent } from '@werkerai/domain';
import { expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import TeamSetup from './team-setup.svelte';

const setup = (
	status: FactoryTeamSetup['status'],
	error: string | null = null,
): FactoryTeamSetup => ({
	id: 'setup',
	run_id: 'run',
	status,
	error,
	created_at: '2026-11-24T10:00:00Z',
});

const members = [
	{
		id: 'm1',
		name: 'Briefing editor',
		role: 'lead' as const,
		responsibilities: 'Plans the week and reports to you.',
	},
	{
		id: 'm2',
		name: 'Competitor researcher',
		role: 'member' as const,
		responsibilities: 'Finds what competitors shipped.',
	},
];

const said = (id: number, text: string, done: boolean): RunEvent => ({
	id,
	at: '2026-11-24T10:00:01Z',
	kind: 'creation',
	text,
	data: {
		type: 'creation',
		line: '0.say',
		kind: 'saying',
		text,
		done,
	},
});

test('a factory whose team was never set up from a brief shows nothing', async () => {
	const { container } = await render(TeamSetup, {
		setup: null,
		members,
		retry: vi.fn(),
	});

	expect(container.textContent?.trim()).toBe('');
});

test('a setup under way says so, with what its generator last said', async () => {
	const view = await render(TeamSetup, {
		setup: setup('working'),
		members,
		retry: vi.fn(),
	});

	await expect
		.element(page.getByRole('heading'))
		.toHaveTextContent('Setting up the team from your brief…');
	// Nothing claimed yet: it waits for a worker.
	await expect
		.element(page.getByText('Waiting for a worker…'))
		.toBeVisible();

	await view.rerender({
		events: [
			{
				id: 1,
				at: '2026-11-24T10:00:00Z',
				kind: 'step',
				text: 'setting up the team',
				data: { type: 'generating' },
			},
			said(2, 'Planning a researcher', false),
			said(3, 'Planning a researcher and a writer.', true),
		],
	});
	await expect
		.element(page.getByText('Planning a researcher and a writer.'))
		.toBeVisible();
	// The preset members are not presented as the team while it is written.
	await expect
		.element(page.getByText('Briefing editor'))
		.not.toBeInTheDocument();
});

test('a finished setup shows who each member is in one line each', async () => {
	await render(TeamSetup, {
		setup: setup('done'),
		members,
		retry: vi.fn(),
	});

	await expect
		.element(page.getByRole('heading'))
		.toHaveTextContent('The team for this work');

	const items = page.getByRole('listitem');

	await expect
		.element(items.nth(0))
		.toHaveTextContent(
			'Briefing editor Lead Plans the week and reports to you.',
		);
	await expect
		.element(items.nth(1))
		.toHaveTextContent(
			'Competitor researcher Finds what competitors shipped.',
		);
});

test('a finished setup steps aside once the factory has conversations', async () => {
	const { container } = await render(TeamSetup, {
		setup: setup('done'),
		members,
		show_team: false,
		retry: vi.fn(),
	});

	expect(container.textContent?.trim()).toBe('');
});

test('a failed setup says why, that the team is as it was, and tries again', async () => {
	const retry = vi.fn().mockResolvedValue(undefined);

	await render(TeamSetup, {
		setup: setup('failed', 'No connection offers model big.'),
		members,
		can_retry: true,
		retry,
	});

	await expect
		.element(
			page.getByText('The team was not set up from your brief'),
		)
		.toBeVisible();
	await expect
		.element(page.getByText('No connection offers model big.'))
		.toBeVisible();
	await expect
		.element(page.getByText(/It has the members it had before/))
		.toBeVisible();
	await page.getByRole('button', { name: 'Try again' }).click();
	expect(retry).toHaveBeenCalledOnce();
});

test('a retry that is refused shows the reason; a viewer is not offered one', async () => {
	const retry = vi
		.fn()
		.mockRejectedValue(new Error('This team has work in progress.'));

	const view = await render(TeamSetup, {
		setup: setup('failed', 'model error'),
		members,
		can_retry: true,
		retry,
	});

	await page.getByRole('button', { name: 'Try again' }).click();
	await expect
		.element(page.getByText('This team has work in progress.'))
		.toBeVisible();

	await view.rerender({ can_retry: false });
	await expect
		.element(page.getByRole('button', { name: 'Try again' }))
		.not.toBeInTheDocument();
});
