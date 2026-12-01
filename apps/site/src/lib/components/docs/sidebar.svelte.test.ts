import { SidebarWidth } from '@werkerai/ui/sidebar-resize';
import { expect, test } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import DocSidebar from './sidebar-harness.svelte';

const docs = [
	{ slug: 'index', title: 'Werker documentation' },
	{ slug: 'sandboxes', title: 'Sandboxes' },
	{ slug: 'scores', title: 'Scores' },
];

const open_sidebar = async (current: string) => {
	await page.viewport(1200, 800);
	await render(DocSidebar, {
		docs,
		current,
		width: new SidebarWidth('doc-sidebar-test'),
	});
};

test('marks the doc being read', async () => {
	await open_sidebar('/docs/sandboxes');

	await expect
		.element(page.getByRole('link', { name: 'Sandboxes' }))
		.toHaveAttribute('aria-current', 'page');
	await expect
		.element(page.getByRole('link', { name: 'Scores' }))
		.not.toHaveAttribute('aria-current');
});

test('filters by title, and says when nothing matches', async () => {
	await open_sidebar('/docs');
	const filter = page.getByRole('searchbox', { name: 'Filter docs' });

	await filter.fill('SAND');
	await expect
		.element(page.getByRole('link', { name: 'Sandboxes' }))
		.toBeVisible();
	await expect
		.element(page.getByRole('link', { name: 'Scores' }))
		.not.toBeInTheDocument();

	await filter.fill('nothing like this');
	await expect
		.element(page.getByText('No docs match.'))
		.toBeVisible();
});

test('always credits wiki0, with its command', async () => {
	await open_sidebar('/docs');

	await expect
		.element(page.getByText('pnpx @wiki0/cli ui .'))
		.toBeVisible();
	await expect
		.element(page.getByRole('link', { name: 'Get wiki0' }))
		.toHaveAttribute('href', 'https://wiki0.app');
});
