import { expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import DocNav from './doc-nav.svelte';

const docs = [
	{ slug: 'index', title: 'Werker documentation' },
	{ slug: 'sandboxes', title: 'Sandboxes' },
	{ slug: 'scores', title: 'Scores' },
];

test('marks the doc being read', async () => {
	await render(DocNav, { docs, current: '/docs/sandboxes' });

	await expect
		.element(page.getByRole('link', { name: 'Sandboxes' }))
		.toHaveAttribute('aria-current', 'page');
	await expect
		.element(page.getByRole('link', { name: 'Scores' }))
		.not.toHaveAttribute('aria-current');
});

test('filters by title, and says when nothing matches', async () => {
	await render(DocNav, { docs, current: '/docs' });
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

test('says when a link is followed, so a sheet can close', async () => {
	const onpick = vi.fn();

	await render(DocNav, { docs, current: '/docs', onpick });
	const link = page.getByRole('link', { name: 'Scores' });

	link
		.element()
		.addEventListener('click', (event) => event.preventDefault());
	await link.click();
	expect(onpick).toHaveBeenCalledOnce();
});
