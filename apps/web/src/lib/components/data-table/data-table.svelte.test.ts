import { first_page, type ListQuery } from '@werkerai/domain';
import * as Tooltip from '@werkerai/ui/tooltip';
import { expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import DataTable from './data-table.test-fixture.svelte';

const jobs = (count: number) =>
	Array.from({ length: count }, (_, index) => ({
		id: `job-${index + 1}`,
		name: `Job ${index + 1}`,
		state: index % 2 ? 'open' : 'closed',
	}));

test('a table given every row pages them itself, and its search reaches every page', async () => {
	await render(
		DataTable,
		{
			rows: jobs(120),
		},
		{ wrapper: Tooltip.Provider },
	);
	await expect
		.element(page.getByText('1–50 of 120 jobs'))
		.toBeVisible();
	await expect
		.element(page.getByRole('cell', { name: 'Job 51', exact: true }))
		.not.toBeInTheDocument();
	await page.getByRole('button', { name: 'Next page' }).click();
	await expect
		.element(page.getByText('51–100 of 120 jobs'))
		.toBeVisible();
	await expect
		.element(page.getByRole('cell', { name: 'Job 51', exact: true }))
		.toBeVisible();
	await page.getByRole('searchbox').fill('Job 120');
	await expect.element(page.getByText('1–1 of 1 jobs')).toBeVisible();
	await expect
		.element(page.getByRole('cell', { name: 'Job 120', exact: true }))
		.toBeVisible();
});

test('a short table has no page controls', async () => {
	await render(
		DataTable,
		{
			rows: jobs(25),
		},
		{ wrapper: Tooltip.Provider },
	);
	await expect
		.element(page.getByRole('cell', { name: 'Job 25', exact: true }))
		.toBeVisible();
	await expect
		.element(page.getByRole('button', { name: 'Next page' }))
		.not.toBeInTheDocument();
});

test('a table paged by the server shows its rows as given and asks for what changes', async () => {
	const onquery = vi.fn<(query: ListQuery) => void>();

	await render(
		DataTable,
		{
			rows: jobs(50),
			remote: {
				query: first_page,
				page: 0,
				total: 80,
				all: 400,
				options: { state: [{ value: 'open', count: 7 }] },
				onquery,
			},
		},
		{ wrapper: Tooltip.Provider },
	);
	await expect
		.element(page.getByText('80 of 400 jobs'))
		.toBeVisible();
	await expect
		.element(page.getByText('1–50 of 80 jobs'))
		.toBeVisible();
	await page.getByRole('button', { name: 'Next page' }).click();
	expect(onquery).toHaveBeenLastCalledWith({
		...first_page,
		page: 1,
	});
	await page.getByRole('button', { name: 'Name' }).click();
	expect(onquery).toHaveBeenLastCalledWith({
		...first_page,
		sort: { key: 'name', direction: 'ascending' },
	});
	await page.getByRole('button', { name: 'State' }).click();
	await page.getByRole('menuitemcheckbox', { name: /OPEN/ }).click();
	expect(onquery).toHaveBeenLastCalledWith({
		...first_page,
		filters: { state: ['open'] },
	});
	await page.getByRole('searchbox').fill('  late ');
	await vi.waitFor(() =>
		expect(onquery).toHaveBeenLastCalledWith({
			...first_page,
			search: 'late',
		}),
	);
});

test('a row with detail opens and closes it from its button', async () => {
	await render(
		DataTable,
		{ rows: jobs(2), with_detail: true },
		{ wrapper: Tooltip.Provider },
	);

	const button = page.getByRole('button', {
		name: 'Show what Job 2 holds',
	});

	await expect
		.element(button)
		.toHaveAttribute('aria-expanded', 'false');
	await expect
		.element(page.getByText('Job 2 is open'))
		.not.toBeInTheDocument();
	await button.click();
	await expect.element(page.getByText('Job 2 is open')).toBeVisible();
	await expect
		.element(page.getByText('Job 1 is closed'))
		.not.toBeInTheDocument();
	await button.click();
	await expect
		.element(page.getByText('Job 2 is open'))
		.not.toBeInTheDocument();
});
