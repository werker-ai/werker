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

test('each video says what it shows, and can be played or paused', async () => {
	await render(Page);

	const videos = [...document.querySelectorAll('video')];
	expect(videos.length).toBeGreaterThan(0);

	for (const video of videos) {
		expect(video.getAttribute('aria-label')).toBeTruthy();
		expect(video.preload).toBe('none');
	}

	const controls = page.getByRole('button', { name: /the video$/ });

	// A light and a dark recording share one button.
	expect(controls.all()).toHaveLength(videos.length / 2);
});
