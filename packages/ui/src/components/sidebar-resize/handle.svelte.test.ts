import { beforeEach, expect, test } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page, userEvent } from 'vitest/browser';
import Handle from './handle.svelte';
import {
	SidebarWidth,
	sidebar_width_max,
	sidebar_width_min,
} from './width.svelte.js';

const key = 'sidebar-width-test';

beforeEach(() => localStorage.removeItem(key));

test('remembers a width, kept between its limits', () => {
	const width = new SidebarWidth(key);

	width.set(10_000);
	width.save();

	const later = new SidebarWidth(key);

	later.restore();
	expect(later.px).toBe(sidebar_width_max);

	later.reset();
	later.save();
	expect(localStorage.getItem(key)).toBeNull();
});

test('arrow keys resize, and stop at the narrowest', async () => {
	const width = new SidebarWidth(key);

	await render(Handle, { width, label: 'Resize sidebar' });
	await expect
		.element(page.getByRole('separator', { name: 'Resize sidebar' }))
		.toBeInTheDocument();
	await userEvent.keyboard('{Tab}{ArrowLeft}');
	expect(width.px).toBe(sidebar_width_min);
	expect(localStorage.getItem(key)).toBe(String(sidebar_width_min));
});
