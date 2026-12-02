import { member_marks } from '#lib/factory/marks.js';
import { expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import WaitingCard from './waiting-card.svelte';

const submitted = vi.hoisted(() => vi.fn());

// The same form /decisions leads to: a run's answer, keyed by its pause.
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

const member = member_marks([
	{ agent_id: 'qa', name: 'Quality Reviewer' },
]).get('qa');

const question = {
	run_id: 'run-qa',
	needs: 'Where should finished builds go?',
	resumes: 1,
	subject: 'Build the first version',
};

test('a question is answered in place, for its own pause', async () => {
	await render(WaitingCard, {
		question,
		member,
		room_href: '/factories/f/threads/room',
		can_answer: true,
	});

	await expect
		.element(
			page.getByText(
				'From Quality Reviewer · Build the first version',
			),
		)
		.toBeVisible();
	await expect
		.element(
			page.getByRole('link', { name: 'Open the conversation' }),
		)
		.toHaveAttribute('href', '/factories/f/threads/room');

	await page
		.getByRole('textbox', { name: 'Your answer' })
		.fill('Keep them');
	await page
		.getByRole('button', { name: 'Continue the run' })
		.click();

	expect(submitted).toHaveBeenCalledWith('run-qa-1', {
		run_id: 'run-qa',
		resumes: '1',
		answer: 'Keep them',
	});
});

test('a role that may not answer sees the question without the form', async () => {
	await render(WaitingCard, { question, member, can_answer: false });

	await expect
		.element(page.getByText('Where should finished builds go?'))
		.toBeVisible();
	await expect
		.element(page.getByRole('textbox'))
		.not.toBeInTheDocument();
});
