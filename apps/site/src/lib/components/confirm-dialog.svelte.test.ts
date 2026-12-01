import { waiting_list_copy } from '#lib/messaging.ts';
import { confirm } from '#lib/waiting-list.remote.ts';
import { link_hash } from '#lib/waiting-list.ts';
import { afterEach, expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import ConfirmDialog from './confirm-dialog.svelte';

vi.mock('#lib/waiting-list.remote.ts', () => ({ confirm: vi.fn() }));

vi.mock('$app/navigation', () => ({ replaceState: vi.fn() }));

const copy = waiting_list_copy.dialog;

afterEach(() => {
	history.replaceState(null, '', location.pathname);
});

const open = (token: string) =>
	history.replaceState(null, '', link_hash(token));

test('shows nothing without a link', async () => {
	await render(ConfirmDialog);
	await expect
		.element(page.getByRole('dialog'))
		.not.toBeInTheDocument();
});

test('confirms only when pressed, says so and closes itself', async () => {
	vi.mocked(confirm).mockResolvedValue('done');
	open('fixture');
	await render(ConfirmDialog);

	const button = page.getByRole('button', { name: copy.confirm });

	await expect.element(button).toBeVisible();
	expect(confirm).not.toHaveBeenCalled();
	await button.click();
	expect(confirm).toHaveBeenCalledWith('fixture');
	await expect.element(page.getByText(copy.done_title)).toBeVisible();
	await expect
		.element(page.getByRole('dialog'), { timeout: 8000 })
		.not.toBeInTheDocument();
});

test('an old link offers to join again', async () => {
	vi.mocked(confirm).mockResolvedValue('old_link');
	open('old');
	await render(ConfirmDialog);
	await page.getByRole('button', { name: copy.confirm }).click();

	await expect
		.element(page.getByRole('link', { name: copy.join_again }))
		.toHaveAttribute('href', '#waiting-list');
});

test('says when sign-ups are closed', async () => {
	vi.mocked(confirm).mockResolvedValue('closed');
	open('fixture');
	await render(ConfirmDialog);
	await page.getByRole('button', { name: copy.confirm }).click();

	await expect
		.element(page.getByText(waiting_list_copy.results.closed))
		.toBeVisible();
});
