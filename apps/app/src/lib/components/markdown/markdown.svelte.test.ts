import { markdown_copy } from '#lib/messaging.js';
import { expect, test } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import Markdown from './markdown.svelte';

test('renders model markdown as elements', async () => {
	await render(Markdown, {
		text: '## Findings\n\nA **clear** and *quiet* result.\n\n- [x] First\n- Second\n\n| a | b |\n|---|--:|\n| 1 | 2 |',
	});

	await expect
		.element(page.getByRole('heading', { name: 'Findings' }))
		.toBeVisible();
	expect(document.querySelector('strong')?.textContent).toBe('clear');
	expect(document.querySelector('em')?.textContent).toBe('quiet');
	expect(document.querySelectorAll('li')).toHaveLength(2);
	await expect.element(page.getByRole('checkbox')).toBeChecked();
	await expect
		.element(page.getByRole('cell', { name: '2' }))
		.toBeVisible();
});

test('shows HTML, Svelte syntax and unknown directives as text', async () => {
	const { container } = await render(Markdown, {
		text: 'Hi <img src=x onerror="alert(1)"> and <b>bold</b> {@html x}\n\n<script>alert(1)</script>\n\n::unknown[thing]',
	});

	await expect
		.element(page.getByText('<img src=x onerror="alert(1)">'))
		.toBeVisible();
	await expect.element(page.getByText('{@html x}')).toBeVisible();
	expect(container.textContent).toContain(
		'<script>alert(1)</script>',
	);
	expect(container.textContent).toContain('::unknown[thing]');
	expect(container.querySelector('img, script, b')).toBeNull();
});

test('links images instead of loading them and drops unsafe links', async () => {
	const { container } = await render(Markdown, {
		text: '![A chart](https://example.com/a.png) and [bad](javascript:alert(1))',
	});

	await expect
		.element(page.getByRole('link', { name: 'A chart' }))
		.toHaveAttribute('href', 'https://example.com/a.png');
	expect(container.querySelectorAll('a')).toHaveLength(1);
	expect(container.querySelector('img')).toBeNull();
});

test('places a component for a file directive', async () => {
	await render(Markdown, { text: '::file[report.csv]' });

	await expect
		.element(page.getByText(markdown_copy.missing_file('report.csv')))
		.toBeVisible();
});
