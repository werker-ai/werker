import { expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import Fixture from './needs-input.test-fixture.svelte';

const submitted = vi.hoisted(() => vi.fn());

vi.mock('#lib/remote/runs.remote.js', () => ({
	answer_run: {
		for: (key: string) => ({
			fields: {
				run_id: {
					as: (_type: string, value: string) => ({
						name: 'run_id',
						value,
					}),
				},
				resumes: {
					as: (_type: string, value: string) => ({
						name: 'resumes',
						value,
					}),
				},
				answer: { as: () => ({ name: 'answer' }) },
				allIssues: () => [],
			},
			pending: 0,
			enhance: (
				callback: (options: {
					submit: () => Promise<void>;
				}) => Promise<void>,
			) => ({
				onsubmit: (event: SubmitEvent) => {
					event.preventDefault();
					const form = event.currentTarget;

					if (!(form instanceof HTMLFormElement)) return;
					void callback({
						submit: async () => {
							submitted(key, Object.fromEntries(new FormData(form)));
						},
					});
				},
			}),
		}),
	},
}));

test('each question has its own accessible answer and submits its own pause', async () => {
	const onanswered = vi.fn();
	await render(Fixture, { onanswered });

	const first = page.getByRole('textbox', {
		name: 'Your answer First question',
	});

	const second = page.getByRole('textbox', {
		name: 'Your answer Second question',
	});

	await first.fill('first answer');
	await second.fill('second answer');
	await expect.element(first).toHaveValue('first answer');
	await expect.element(second).toHaveValue('second answer');
	await page
		.getByRole('button', { name: 'Continue the run' })
		.nth(1)
		.click();
	expect(submitted).toHaveBeenCalledWith('run-b-2', {
		run_id: 'run-b',
		resumes: '2',
		answer: 'second answer',
	});
	expect(onanswered).toHaveBeenCalledWith('b');
	await expect.element(first).toHaveValue('first answer');
});
