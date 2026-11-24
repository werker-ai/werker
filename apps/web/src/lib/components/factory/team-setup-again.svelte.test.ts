import { expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import TeamSetupAgain from './team-setup-again.svelte';

const again = () =>
	page.getByRole('button', {
		name: 'Set up the team again from the brief',
	});

test('the brief can be edited and is sent trimmed when the team is set up again', async () => {
	const run = vi.fn().mockResolvedValue(undefined);

	await render(TeamSetupAgain, { brief: 'Write briefings', run });

	const brief = page.getByRole('textbox', {
		name: 'What this team works on',
	});

	await expect.element(brief).toHaveValue('Write briefings');
	await brief.fill('  Write release notes  ');
	await again().click();
	expect(run).toHaveBeenCalledExactlyOnceWith('Write release notes');
	await expect
		.element(page.getByRole('status'))
		.toHaveTextContent(
			'Started. The factory page shows the team when it is ready.',
		);
});

test('an empty brief is not sent', async () => {
	const run = vi.fn();

	await render(TeamSetupAgain, { brief: '', run });
	await again().click();
	expect(run).not.toHaveBeenCalled();
	await expect
		.element(page.getByRole('alert'))
		.toHaveTextContent('Say what the team works on first.');
});

test('a refusal while the team is working is shown, and nothing is reported as started', async () => {
	const run = vi
		.fn()
		.mockRejectedValue(
			new Error(
				'This team has work in progress. Try again when it has finished.',
			),
		);

	await render(TeamSetupAgain, { brief: 'Write briefings', run });
	await again().click();
	await expect
		.element(page.getByRole('alert'))
		.toHaveTextContent(
			'This team has work in progress. Try again when it has finished.',
		);
	await expect
		.element(page.getByRole('status'))
		.not.toBeInTheDocument();
});

test('a setup under way cannot be started again', async () => {
	const run = vi.fn();

	await render(TeamSetupAgain, {
		brief: 'Write briefings',
		working: true,
		run,
	});
	await expect
		.element(
			page.getByRole('button', { name: 'Setting up the team…' }),
		)
		.toBeDisabled();
	expect(run).not.toHaveBeenCalled();
});
