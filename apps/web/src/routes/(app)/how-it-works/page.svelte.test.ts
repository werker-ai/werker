import { things } from '@werkerai/domain';
import { expect, test } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import Page from './+page.svelte';

test('the process map says each stage in full, from the registry', async () => {
	await render(Page);

	await expect
		.element(
			page.getByRole('figure', {
				name: 'How work moves through Werker',
			}),
		)
		.toBeInTheDocument();

	const queue = page
		.getByRole('button', { name: 'Queue the run', exact: true })
		.element()
		.closest('[data-slot="card"]');

	expect(queue?.textContent).toContain(things.run.summary);
	expect(queue?.textContent).toContain('run_steps');
	expect(queue?.textContent).toContain('queued');
});

test('a stage that nothing starts yet is marked planned', async () => {
	await render(Page);

	const incoming = page
		.getByRole('button', { name: 'Incoming work', exact: true })
		.element()
		.closest('[data-slot="card"]');

	expect(incoming?.textContent).toContain('Planned');
});

test('choosing a stage marks it chosen', async () => {
	await render(Page);

	const stage = page.getByRole('button', {
		name: 'A worker claims it',
		exact: true,
	});

	await stage.click();

	await expect.element(stage).toHaveAttribute('aria-pressed', 'true');
});

test('the code map lists what each workspace may import', async () => {
	await render(Page);

	await page.getByRole('tab', { name: 'How the code fits' }).click();

	await expect
		.element(
			page.getByRole('figure', {
				name: 'How Werker’s code fits together',
			}),
		)
		.toBeInTheDocument();

	const web = page
		.getByRole('button', { name: 'web', exact: true })
		.element()
		.closest('[data-slot="card"]');

	expect(web?.textContent).toContain('@werkerai/core');
	expect(web?.textContent).not.toContain('@werkerai/db');
});
