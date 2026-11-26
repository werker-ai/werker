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
		.element(
			page
				.getByRole('region', { name: 'Where it stands' })
				.getByText(/not hardened for public deployment/),
		)
		.toBeVisible();
});

test('marks the hosted offerings as planned', async () => {
	await render(Page);

	const offerings = page.getByRole('region', {
		name: 'Three ways to run it',
	});

	for (const name of ['Hosted white-label', 'Cloud']) {
		const offering = offerings.getByRole('listitem').filter({
			has: page.getByRole('heading', { name, exact: true }),
		});

		await expect
			.element(offering.getByText('Planned', { exact: true }))
			.toBeVisible();
	}
});

test('sends a reader on to the page with the detail', async () => {
	await render(Page);

	await expect
		.element(
			page.getByRole('link', {
				name: 'Everything built and not built',
			}),
		)
		.toHaveAttribute('href', '/status');
});
