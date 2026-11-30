import { expect, test } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import Page from './+page.svelte';

test('introduces Werker and says how early it is', async () => {
	await render(Page);

	await expect
		.element(
			page.getByRole('heading', {
				name: 'Describe the work. AI agents do it.',
			}),
		)
		.toBeVisible();
	await expect
		.element(
			page
				.getByRole('region', { name: 'Where it stands' })
				.getByText(/Werker is early/),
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

test('each reel says what it shows, and can be played or paused', async () => {
	await render(Page);

	const reels = page.getByRole('figure').all();
	expect(reels).toHaveLength(6);

	for (const reel of reels) {
		expect(reel.element().getAttribute('aria-label')).toBeTruthy();
		await expect
			.element(reel.getByRole('button', { name: /the demo$/ }))
			.toBeInTheDocument();
	}
});

test('the first button goes to the waiting list', async () => {
	await render(Page);

	await expect
		.element(
			page.getByRole('link', { name: 'Join the waiting list' }),
		)
		.toHaveAttribute('href', '#waiting-list');
	await expect
		.element(page.getByRole('region', { name: 'Interested?' }))
		.toBeVisible();
});
