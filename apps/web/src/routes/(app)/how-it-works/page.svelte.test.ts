import { things } from '@werkerai/domain';
import * as Tooltip from '@werkerai/ui/tooltip';
import { expect, test } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import Page from './+page.svelte';

test('a stage opens in the side panel, said in full from the registry', async () => {
	await render(Page, {}, { wrapper: Tooltip.Provider });

	await expect
		.element(
			page.getByRole('figure', {
				name: 'How work moves through Werker',
			}),
		)
		.toBeInTheDocument();

	await page
		.getByRole('button', { name: 'Queue the run', exact: true })
		.click();

	const panel = page.getByRole('complementary', {
		name: 'The chosen stage',
	});

	await expect
		.element(panel.getByRole('heading', { name: 'Queue the run' }))
		.toBeInTheDocument();

	const text = panel.element().textContent;

	expect(text).toContain(things.run.summary);
	expect(text).toContain('run_steps');
	expect(text).toContain('queued');
});

test('a stage that nothing starts yet is marked planned', async () => {
	await render(Page, {}, { wrapper: Tooltip.Provider });

	await page
		.getByRole('button', { name: 'Incoming work', exact: true })
		.click();

	const panel = page.getByRole('complementary', {
		name: 'The chosen stage',
	});

	await expect
		.element(panel.getByRole('heading', { name: 'Incoming work' }))
		.toBeInTheDocument();
	expect(panel.element().textContent).toContain('Planned');
});

test('the code map lists what each workspace may import', async () => {
	await render(Page, {}, { wrapper: Tooltip.Provider });

	await page.getByRole('tab', { name: 'How the code fits' }).click();

	await expect
		.element(
			page.getByRole('figure', {
				name: 'How Werker’s code fits together',
			}),
		)
		.toBeInTheDocument();

	await page
		.getByRole('button', { name: 'web', exact: true })
		.click();

	const panel = page.getByRole('complementary', {
		name: 'The chosen stage',
	});

	await expect
		.element(panel.getByRole('heading', { name: 'web' }))
		.toBeInTheDocument();

	const text = panel.element().textContent;

	expect(text).toContain('@werkerai/core');
	expect(text).not.toContain('@werkerai/db');
});
