import { expect, test } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import Page from './+page.svelte';

test('introduces Werker and makes the scaffold status clear', async () => {
	await render(Page);

	await expect
		.element(
			page.getByRole('heading', { name: 'Describe the work.' }),
		)
		.toBeVisible();
	await expect
		.element(page.getByRole('region', { name: 'A fresh start' }))
		.toHaveTextContent(
			'A fresh start This is the project scaffold. Workflow generation and execution are not connected yet.',
		);
});
