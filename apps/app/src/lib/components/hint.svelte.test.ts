import * as Tooltip from '@werkerai/ui/tooltip';
import { createRawSnippet } from 'svelte';
import { expect, test } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page, userEvent } from 'vitest/browser';
import Hint from './hint.svelte';

const children = createRawSnippet(() => ({
	render: () => '<span>Cost</span>',
}));

test('focus reveals the explanation; Escape dismisses it without moving focus', async () => {
	const view = await render(
		Hint,
		{
			text: 'Missing a price',
			children,
		},
		{ wrapper: Tooltip.Provider },
	);

	// Start inside the fixture rather than tabbing through the browser runner.
	const before = document.createElement('button');
	view.container.prepend(before);
	before.focus();
	await userEvent.tab();
	expect(document.activeElement).toBe(
		view.container.querySelector('[data-slot="tooltip-trigger"]'),
	);
	const tooltip = page.getByRole('tooltip');
	await expect.element(tooltip).toHaveTextContent('Missing a price');
	const trigger = document.activeElement;
	expect(trigger?.getAttribute('aria-describedby')).toBe(
		tooltip.element().id,
	);
	await userEvent.keyboard('{Escape}');
	await expect.element(tooltip).not.toBeInTheDocument();
	expect(document.activeElement).toBe(trigger);
});

test('hover reveals a hint and an absent hint leaves plain text', async () => {
	const view = await render(
		Hint,
		{
			text: 'Missing a price',
			children,
		},
		{ wrapper: Tooltip.Provider },
	);

	await page.getByText('Cost').hover();
	await expect.element(page.getByRole('tooltip')).toBeVisible();
	await view.rerender({ text: undefined });

	await expect
		.element(page.getByRole('tooltip'))
		.not.toBeInTheDocument();
	await expect.element(page.getByText('Cost')).toBeVisible();
	expect(view.container.querySelector('[tabindex]')).toBeNull();
});
