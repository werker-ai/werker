import { waiting_list_copy as copy } from '#lib/messaging.ts';
import { expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import WaitingListForm from './waiting-list-form.svelte';

const join = vi.hoisted(() => {
	const field = (name: string) => ({
		as: (type: string, value?: string) => ({ name, type, value }),
		issues: () => undefined,
	});

	return {
		fields: {
			email: field('email'),
			interest: field('interest'),
			website: field('website'),
		},
		pending: 0,
		result: 'closed',
	};
});

vi.mock('#lib/waiting-list.remote.ts', () => ({ join }));

test('sends the interest picked, and says when sign-ups are closed', async () => {
	const { container } = await render(WaitingListForm);

	await page
		.getByRole('radio', { name: copy.interests.host })
		.click();

	const form = container.querySelector('form');

	expect(form && new FormData(form).get('interest')).toBe('host');
	await expect
		.element(page.getByText(copy.results.closed))
		.toBeVisible();
});
