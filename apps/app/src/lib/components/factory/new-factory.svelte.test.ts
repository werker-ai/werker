import * as Tooltip from '@werkerai/ui/tooltip';
import { expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import NewFactory from './new-factory.svelte';

const mocks = vi.hoisted(() => ({ submitted: vi.fn() }));

vi.mock('#lib/remote/runs.remote.js', async () => {
	const { fake_queue_run } =
		await import('../composer/form.test-fixture.svelte.ts');

	return {
		queue_run: fake_queue_run(mocks.submitted),
		get_run_detail: vi.fn(),
	};
});

const mentionable = {
	connections: [],
	agents: [],
	workflows: [],
	projects: [],
	starters: [{ id: 'starter-1', name: 'Briefing team' }],
};

const props = (overrides = {}) => ({
	open: true,
	models: [{ id: 'model', label: 'Model', adapter: 'test' }],
	mentionable,
	...overrides,
});

test('opens with the composer, made to create a factory', async () => {
	await render(NewFactory, props(), { wrapper: Tooltip.Provider });

	await expect
		.element(page.getByRole('dialog', { name: 'New factory' }))
		.toBeVisible();
	await page
		.getByRole('textbox', { name: 'Describe the work.' })
		.fill('Research competitors weekly');
	await page.getByRole('button', { name: 'Start' }).click();

	await vi.waitFor(() => expect(mocks.submitted).toHaveBeenCalled());
	expect(mocks.submitted.mock.calls.at(-1)![0]).toMatchObject({
		description: 'Research competitors weekly',
		kind: 'factory',
	});
});

test('opened from a saved team, starts from it', async () => {
	await render(NewFactory, props({ starter_id: 'starter-1' }), {
		wrapper: Tooltip.Provider,
	});

	await expect
		.element(
			page.getByRole('combobox', { name: 'Start from a saved team' }),
		)
		.toHaveTextContent('Briefing team');
	await page
		.getByRole('textbox', { name: 'Describe the work.' })
		.fill('A weekly briefing');
	await page.getByRole('button', { name: 'Start' }).click();

	await vi.waitFor(() => expect(mocks.submitted).toHaveBeenCalled());
	expect(mocks.submitted.mock.calls.at(-1)![0]).toMatchObject({
		kind: 'factory',
		starter_id: 'starter-1',
	});
});

test('closed, nothing shows', async () => {
	await render(NewFactory, props({ open: false }), {
		wrapper: Tooltip.Provider,
	});

	await expect
		.element(page.getByRole('dialog'))
		.not.toBeInTheDocument();
});
