import { expect, test } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import Page from './+page.svelte';

test('introduces Werker and says how early it is', async () => {
	await render(Page);

	await expect
		.element(
			page.getByRole('heading', { name: 'Describe the work.' }),
		)
		.toBeVisible();
	await expect
		.element(page.getByRole('region', { name: 'A fresh start' }))
		.toHaveTextContent(
			'A fresh start Early and not hardened: describe some work and Werker builds and runs it.',
		);
});
